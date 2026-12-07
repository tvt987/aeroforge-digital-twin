import { startTransition, useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  ClinicalDaylightPMREM,
  HoverCalloutManager,
  ObsidianLabPMREM,
  StudioStageRuntime,
  WarmHalogenBayPMREM,
  dampFactor,
  updateBayLaserGridFloorUniforms,
  updateBayThermalFieldUniforms,
  updatePlasmaSparkArcUniforms,
  updateSectionCutawayUniforms,
  updateVolumetricFieldUniforms,
  type CalloutAnchor,
  type StudioPmremRig,
} from '../graphics';
import { CAMERA_PRESETS } from '../data/factoryCatalog';
import {
  createFactoryAudioFoley,
  type FactoryAudioFoleyEngine,
} from '../engines/factoryAudioFoley';
import {
  createInitialGuidedTourState,
  getGuidedTourStopByIndex,
  GUIDED_TOUR_STOPS,
  jumpToGuidedTourStop,
  stepGuidedTourInPlace,
  toggleGuidedTour,
  type GuidedTourState,
  type GuidedTourStopId,
} from '../engines/guidedTourDirector';
import {
  applyMazePreset,
  clearFloorObstacles,
  commandRobotTarget3D,
  createInitialFactorySimulation,
  FACTORY_LAYOUT,
  gridToWorld,
  injectDefectivePart,
  parseCellKey,
  resumeAutoCycle,
  SMOKE_POOL_SIZE,
  SPARK_POOL_SIZE,
  stepFactorySimulation,
  toggleFloorObstacle,
  worldToGrid,
  type AgvAgentState,
  type CommandIkTarget,
  type FactorySimulationState,
  type InspectableMachineId,
  type InteractiveFloorMode,
  type RobotLivePhase,
  type VisionInspectionFrame,
} from '../engines/factoryLiveSimulation';
import {
  createInitialLivingActivityState,
  getLivingActivityPhaseSpec,
  LIVING_ACTIVITY_PHASES,
  selectLivingActivityPhase,
  stepLivingActivityInPlace,
  toggleLivingActivityAutoCycle,
  type LivingActivityDirectorState,
  type LivingActivityPhaseId,
} from '../engines/livingActivityDirector';
import { temperatureToIronbowHex } from '../engines/factoryTwin';
import type {
  ActiveFaults,
  CameraPresetId,
  FaultId,
  JointAnglesDeg,
  Lang,
  OeeTelemetry,
  RobotControlMode,
} from '../types/factory';
import {
  buildAerospaceFabBayEnclosure,
  buildAtcAndGasStation,
  buildSculptedAgvForklift,
  buildSculptedCncCenter,
  buildSculptedKr60Robot,
  computeFabBayCutawayVisibility,
  createAeroForgeMaterialKit,
  createSculptedWorkpiecePair,
  type AeroForgeMaterialKit,
} from './aeroforgeSceneBuilders';
import {
  createContactShadowTexture,
  createFactoryFloorTexture,
  createGantryBannerTexture,
  createHazardCrateTexture,
  createSmokeParticleTexture,
  type BayLightingMode,
} from './factoryEnvironment';
import { buildLivingFactoryActors } from './livingFactoryActorsBuilder';
import { MachineTelemetryOverlay } from './MachineTelemetryOverlay';
import { VisionInspectorPip } from './VisionInspectorPip';

export interface FactoryTwinStage3DProps {
  cameraPreset: CameraPresetId;
  bayLightingMode: BayLightingMode;
  cutawayActive: boolean;
  lang: Lang;
  robotMode: RobotControlMode;
  jointAngles: JointAnglesDeg;
  isWelding: boolean;
  activeFaults: ActiveFaults;
  telemetry: OeeTelemetry;
  simPaused?: boolean;
  resetSignal?: number;
  onQaInspect?: (passed: boolean) => void;
  onSetFault: (faultId: FaultId, active: boolean) => void;
  onClearFaults: () => void;
  onToggleThermal: () => void;
  onToggleCutaway: () => void;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
}

interface HudSyncSnapshot {
  visionFrame: VisionInspectionFrame;
  passedCount: number;
  rejectedCount: number;
  scrapBinCount: number;
  cncSpindleRpm: number;
  cncCuttingActive: boolean;
  robotPhase: RobotLivePhase;
  obstacleCount: number;
  lastNodesExplored: number;
  lastReplanMs: number;
  agvCollisions: number;
  agvs: [AgvAgentState, AgvAgentState];
  commandIkTarget: CommandIkTarget | null;
}

const DEG2RAD = Math.PI / 180;

const MACHINE_FOCUS_VIEWS: Record<
  InspectableMachineId,
  {
    pos: [number, number, number];
    look: [number, number, number];
    anchor: [number, number, number];
    radius: number;
    labelEn: string;
    labelVi: string;
  }
> = {
  'kr60-robot': {
    pos: [2.75, 2.55, 3.15],
    look: [0.0, 1.15, 0.0],
    anchor: [0.0, 2.15, 0.0],
    radius: 0.95,
    labelEn: 'KR-60 6-Axis Weld Robot',
    labelVi: 'Robot Hàn 6 Trục KR-60',
  },
  'cnc-mill': {
    pos: [2.35, 3.25, 4.95],
    look: [-0.85, 1.15, -0.75],
    anchor: [-1.15, 2.55, -0.95],
    radius: 1.35,
    labelEn: '5-Axis CNC Center #2',
    labelVi: 'Trung Tâm CNC 5 Trục #2',
  },
  'vision-gate': {
    pos: [4.6, 2.25, 4.15],
    look: [2.65, 1.05, 1.15],
    anchor: [2.35, 2.25, 1.38],
    radius: 1.05,
    labelEn: 'Optical QA Gate & Ram',
    labelVi: 'Cổng Thị Giác & Piston',
  },
  'agv-01': {
    pos: [2.2, 3.45, 7.6],
    look: [0.2, 0.45, 3.8],
    anchor: [0.2, 1.1, 3.8],
    radius: 0.78,
    labelEn: 'Autonomous Forklift AGV-01',
    labelVi: 'Xe Nâng Tự Hành AGV-01',
  },
  'agv-02': {
    pos: [-2.2, 3.45, 7.6],
    look: [-0.2, 0.45, 4.2],
    anchor: [-0.2, 1.1, 4.2],
    radius: 0.78,
    labelEn: 'Autonomous Forklift AGV-02',
    labelVi: 'Xe Nâng Tự Hành AGV-02',
  },
};

export function FactoryTwinStage3D({
  cameraPreset,
  bayLightingMode,
  cutawayActive,
  lang,
  robotMode,
  jointAngles,
  isWelding,
  activeFaults,
  telemetry,
  simPaused = false,
  resetSignal = 0,
  onSetFault,
  onClearFaults,
  onToggleThermal,
  onToggleCutaway,
  onSelectCameraPreset,
}: FactoryTwinStage3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const fpsBadgeTextRef = useRef<HTMLSpanElement | null>(null);
  const liveTelemetryRef = useRef<HTMLSpanElement | null>(null);
  const hoverPinElRef = useRef<HTMLDivElement | null>(null);
  const hoverPinTitleRef = useRef<HTMLSpanElement | null>(null);
  const hoverPinSubRef = useRef<HTMLSpanElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Interactive Floor & Inspector State (Vision PIP & Shader Inspector start CLOSED on Hero arrival!)
  const [floorMode, setFloorMode] = useState<InteractiveFloorMode>('inspect');
  const [selectedMachine, setSelectedMachine] = useState<InspectableMachineId | null>(null);
  const [visionPipOpen, setVisionPipOpen] = useState(false);
  const [inspectorOpen, setInspectorOpen] = useState(false);
  const inspectorRef = useRef<{
    recordFrame: (ms: number) => void;
    unmountHud: () => void;
    mountHud: (el: HTMLElement) => HTMLElement | null;
    dispose: () => void;
  } | null>(null);
  const stageHandlesRef = useRef<{
    scene: THREE.Scene;
    renderer: THREE.WebGLRenderer;
    keyLight: THREE.DirectionalLight;
  } | null>(null);

  // Pure deterministic live factory simulation ref
  const simRef = useRef<FactorySimulationState | null>(null);
  if (!simRef.current) {
    simRef.current = createInitialFactorySimulation();
  }

  // Wave 18 Living World Activity Choreography Director (zero-allocation ref + discrete React phase state)
  const livingDirectorRef = useRef<LivingActivityDirectorState | null>(null);
  if (!livingDirectorRef.current) {
    livingDirectorRef.current = createInitialLivingActivityState('pre-check', false);
  }
  const [activityPhase, setActivityPhase] = useState<LivingActivityPhaseId>('pre-check');
  const [activityAutoCycle, setActivityAutoCycle] = useState<boolean>(false);

  // Wave 19C Opt-In Procedural Web Audio Smart Factory Foley (STRICTLY MUTED BY DEFAULT!)
  const audioFoleyRef = useRef<FactoryAudioFoleyEngine | null>(null);
  const [soundEnabled, setSoundEnabled] = useState<boolean>(false);

  // Wave 19C Guided Cinematic Camera Tour Director (4 aerospace smart-factory landmarks)
  const tourRef = useRef<GuidedTourState | null>(null);
  if (!tourRef.current) {
    tourRef.current = createInitialGuidedTourState(false);
  }
  const [tourActive, setTourActive] = useState<boolean>(false);
  const [tourStopIndex, setTourStopIndex] = useState<number>(0);
  const liveCameraPosRef = useRef<[number, number, number]>([3.65, 5.05, 10.25]);

  useEffect(() => {
    const foley = createFactoryAudioFoley({ attachLifecycleListeners: true });
    audioFoleyRef.current = foley;
    return () => {
      foley.dispose();
      audioFoleyRef.current = null;
    };
  }, []);

  useEffect(() => {
    audioFoleyRef.current?.setSimPaused(simPaused);
  }, [simPaused]);

  const stopGuidedTourQuietly = useCallback(() => {
    const cur = tourRef.current;
    if (!cur || !cur.active) return;
    cur.active = false;
    startTransition(() => {
      setTourActive(false);
    });
  }, []);

  const handleToggleSound = useCallback(() => {
    const foley = audioFoleyRef.current;
    if (!foley) return;
    const nextOn = foley.toggle();
    setSoundEnabled(nextOn);
    if (nextOn) {
      const phase = livingDirectorRef.current?.activePhase ?? 'pre-check';
      if (phase === 'laser-qc') {
        foley.triggerLaserQcPing();
      } else if (phase === 'sign-off') {
        foley.triggerEmeraldPassChime();
      } else if (phase === 'machining') {
        foley.triggerMachiningSpoolCue();
      }
    }
  }, []);

  const handleSelectActivityPhase = useCallback((phaseId: LivingActivityPhaseId) => {
    const cur = livingDirectorRef.current;
    if (!cur) return;
    const next = selectLivingActivityPhase(cur, phaseId, { disableAutoCycle: true });
    livingDirectorRef.current = next;
    startTransition(() => {
      setActivityPhase(next.activePhase);
      setActivityAutoCycle(next.autoCycle);
    });
  }, []);

  const handleToggleActivityAutoCycle = useCallback(() => {
    const cur = livingDirectorRef.current;
    if (!cur) return;
    const next = toggleLivingActivityAutoCycle(cur);
    livingDirectorRef.current = next;
    startTransition(() => {
      setActivityAutoCycle(next.autoCycle);
    });
  }, []);

  const handleToggleTour = useCallback(() => {
    const cur = tourRef.current;
    if (!cur) return;
    const look = camControlRef.current.currentLook;
    const next = toggleGuidedTour(cur, {
      currentPos: liveCameraPosRef.current,
      currentLook: [look.x, look.y, look.z],
    });
    tourRef.current = next;
    if (next.active) {
      setSelectedMachine(null);
      camControlRef.current.isUserOrbiting = false;
      const stop = getGuidedTourStopByIndex(next.stopIndex);
      if (livingDirectorRef.current) {
        livingDirectorRef.current = selectLivingActivityPhase(
          livingDirectorRef.current,
          stop.linkedPhase,
          { disableAutoCycle: true },
        );
      }
      startTransition(() => {
        setTourActive(true);
        setTourStopIndex(next.stopIndex);
        setActivityPhase(stop.linkedPhase);
        setActivityAutoCycle(false);
      });
    } else {
      startTransition(() => {
        setTourActive(false);
      });
    }
  }, []);

  const handleJumpTourStop = useCallback((stopId: GuidedTourStopId) => {
    const cur = tourRef.current;
    if (!cur) return;
    const look = camControlRef.current.currentLook;
    cur.pos[0] = liveCameraPosRef.current[0];
    cur.pos[1] = liveCameraPosRef.current[1];
    cur.pos[2] = liveCameraPosRef.current[2];
    cur.look[0] = look.x;
    cur.look[1] = look.y;
    cur.look[2] = look.z;
    const next = jumpToGuidedTourStop(cur, stopId);
    tourRef.current = next;
    setSelectedMachine(null);
    camControlRef.current.isUserOrbiting = false;
    const stop = getGuidedTourStopByIndex(next.stopIndex);
    if (livingDirectorRef.current) {
      livingDirectorRef.current = selectLivingActivityPhase(
        livingDirectorRef.current,
        stop.linkedPhase,
        { disableAutoCycle: true },
      );
    }
    startTransition(() => {
      setTourActive(true);
      setTourStopIndex(next.stopIndex);
      setActivityPhase(stop.linkedPhase);
      setActivityAutoCycle(false);
    });
  }, []);

  // Discrete React HUD snapshot (updated ONLY on explicit user actions — zero rAF setState!)
  const [hud, setHud] = useState<HudSyncSnapshot>(() => {
    const s = simRef.current!;
    return {
      visionFrame: s.latestVisionFrame,
      passedCount: s.passedCount,
      rejectedCount: s.rejectedCount,
      scrapBinCount: s.scrapBinCount,
      cncSpindleRpm: s.cncSpindleRpm,
      cncCuttingActive: s.cncCuttingActive,
      robotPhase: s.robotPhase,
      obstacleCount: s.obstacles.size,
      lastNodesExplored: s.lastNodesExplored,
      lastReplanMs: s.lastReplanMs,
      agvCollisions: s.agvCollisions,
      agvs: [{ ...s.agvs[0] }, { ...s.agvs[1] }],
      commandIkTarget: s.commandIkTarget,
    };
  });

  const syncHudDiscrete = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
    startTransition(() => {
      setHud({
        visionFrame: { ...s.latestVisionFrame },
        passedCount: s.passedCount,
        rejectedCount: s.rejectedCount,
        scrapBinCount: s.scrapBinCount,
        cncSpindleRpm: s.cncSpindleRpm,
        cncCuttingActive: s.cncCuttingActive,
        robotPhase: s.robotPhase,
        obstacleCount: s.obstacles.size,
        lastNodesExplored: s.lastNodesExplored,
        lastReplanMs: s.lastReplanMs,
        agvCollisions: s.agvCollisions,
        agvs: [{ ...s.agvs[0] }, { ...s.agvs[1] }],
        commandIkTarget: s.commandIkTarget ? { ...s.commandIkTarget } : null,
      });
    });
  }, []);

  const thermalMode = bayLightingMode === 'thermal';

  // Reactive refs read inside rAF without recreating WebGL context
  const stateRef = useRef({
    bayLightingMode,
    thermalMode,
    cutawayActive,
    lang,
    robotMode,
    jointAngles,
    isWelding,
    activeFaults,
    telemetry,
    floorMode,
    selectedMachine,
    simPaused,
  });

  stateRef.current = {
    bayLightingMode,
    thermalMode,
    cutawayActive,
    lang,
    robotMode,
    jointAngles,
    isWelding,
    activeFaults,
    telemetry,
    floorMode,
    selectedMachine,
    simPaused,
  };

  // Dirty flags for instant 3D obstacle, A* path, and lighting transitions
  const obstaclesDirtyRef = useRef(true);
  const pathsDirtyRef = useRef(true);
  const lightingHandlerRef = useRef<((mode: BayLightingMode, cutaway: boolean) => void) | null>(
    null,
  );
  const zoomHandlerRef = useRef<((deltaRadius: number) => void) | null>(null);

  // Camera target & spherical orbit refs
  const camControlRef = useRef({
    targetPos: new THREE.Vector3(3.65, 5.05, 10.25),
    targetLook: new THREE.Vector3(-0.05, 1.08, 0.65),
    currentLook: new THREE.Vector3(-0.05, 1.08, 0.65),
    isUserOrbiting: false,
    spherical: new THREE.Spherical(),
  });

  useEffect(() => {
    stopGuidedTourQuietly();
    const spec = CAMERA_PRESETS.find((c) => c.id === cameraPreset) ?? CAMERA_PRESETS[0];
    camControlRef.current.targetPos.set(spec.position[0], spec.position[1], spec.position[2]);
    camControlRef.current.targetLook.set(spec.target[0], spec.target[1], spec.target[2]);
    camControlRef.current.isUserOrbiting = false;
  }, [cameraPreset, resetSignal, stopGuidedTourQuietly]);

  useEffect(() => {
    lightingHandlerRef.current?.(bayLightingMode, cutawayActive);
  }, [bayLightingMode, cutawayActive]);

  const focusCameraOnMachine = useCallback(
    (id: InspectableMachineId) => {
      stopGuidedTourQuietly();
      const view = MACHINE_FOCUS_VIEWS[id];
      camControlRef.current.targetPos.set(view.pos[0], view.pos[1], view.pos[2]);
      camControlRef.current.targetLook.set(view.look[0], view.look[1], view.look[2]);
      camControlRef.current.isUserOrbiting = false;
    },
    [stopGuidedTourQuietly],
  );

  const handleModeSwitch = useCallback(
    (nextMode: InteractiveFloorMode) => {
      stopGuidedTourQuietly();
      setFloorMode(nextMode);
      if (nextMode === 'obstacle') {
        setSelectedMachine(null);
        camControlRef.current.targetPos.set(0.1, 8.6, 10.2);
        camControlRef.current.targetLook.set(0.0, 0.2, 3.8);
        camControlRef.current.isUserOrbiting = false;
      } else if (nextMode === 'command-ik') {
        setSelectedMachine(null);
        camControlRef.current.targetPos.set(3.15, 3.55, 4.95);
        camControlRef.current.targetLook.set(0.0, 0.92, 0.12);
        camControlRef.current.isUserOrbiting = false;
      } else {
        const spec = CAMERA_PRESETS.find((c) => c.id === 'overview') ?? CAMERA_PRESETS[0];
        camControlRef.current.targetPos.set(spec.position[0], spec.position[1], spec.position[2]);
        camControlRef.current.targetLook.set(spec.target[0], spec.target[1], spec.target[2]);
        camControlRef.current.isUserOrbiting = false;
      }
    },
    [stopGuidedTourQuietly],
  );

  const handleInjectDefect = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
    injectDefectivePart(s);
    setVisionPipOpen(true);
    syncHudDiscrete();
  }, [syncHudDiscrete]);

  const handleDropMazePreset = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
    applyMazePreset(s);
    obstaclesDirtyRef.current = true;
    pathsDirtyRef.current = true;
    syncHudDiscrete();
  }, [syncHudDiscrete]);

  const handleClearObstacles = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
    clearFloorObstacles(s);
    obstaclesDirtyRef.current = true;
    pathsDirtyRef.current = true;
    syncHudDiscrete();
  }, [syncHudDiscrete]);

  const handleResumeAutoCycle = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
    resumeAutoCycle(s);
    syncHudDiscrete();
  }, [syncHudDiscrete]);

  const handleInjectBearingOverheat = useCallback(() => {
    onSetFault('spindle-overheat', true);
    onSetFault('bearing-crack', true);
  }, [onSetFault]);

  const handleExecuteAiRecovery = useCallback(() => {
    onClearFaults();
  }, [onClearFaults]);

  const handleResetOverview = useCallback(() => {
    setSelectedMachine(null);
    onSelectCameraPreset('overview');
    const spec = CAMERA_PRESETS.find((c) => c.id === 'overview') ?? CAMERA_PRESETS[0];
    camControlRef.current.targetPos.set(spec.position[0], spec.position[1], spec.position[2]);
    camControlRef.current.targetLook.set(spec.target[0], spec.target[1], spec.target[2]);
    camControlRef.current.isUserOrbiting = false;
  }, [onSelectCameraPreset]);

  const handleToggleShaderInspector = useCallback(async () => {
    const container = containerRef.current;
    const handles = stageHandlesRef.current;
    if (!container || !handles) return;

    if (inspectorRef.current) {
      if (inspectorOpen) {
        inspectorRef.current.unmountHud();
        setInspectorOpen(false);
      } else {
        inspectorRef.current.mountHud(container);
        setInspectorOpen(true);
      }
      return;
    }

    const { LiveShaderMaterialInspector } = await import('../tools/liveShaderMaterialInspector');
    if (!containerRef.current || !stageHandlesRef.current) return;
    const inst = new LiveShaderMaterialInspector({
      scene: stageHandlesRef.current.scene,
      renderer: stageHandlesRef.current.renderer,
      sunLight: stageHandlesRef.current.keyLight,
      hudOffsetBottomPx: 46,
      createNormalsMaterial: () => new THREE.MeshNormalMaterial(),
    });
    inst.mountHud(containerRef.current);
    inspectorRef.current = inst;
    setInspectorOpen(true);
  }, [inspectorOpen]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 960) / (container.clientHeight || 600),
      0.1,
      90,
    );
    camera.position.copy(camControlRef.current.targetPos);
    camera.lookAt(camControlRef.current.targetLook);

    let cachedRect: DOMRect | null = null;
    let runtime: StudioStageRuntime;
    try {
      runtime = new StudioStageRuntime({
        container,
        scene,
        camera,
        hasRaycast: true,
        enablePostBloomOnHighGpu: false,
        swiftshaderMaxDpr: 1.0,
        swiftshaderMinFrameIntervalMs: 140,
        onResize: () => {
          cachedRect = null;
        },
        onHudMetrics: (fps, workMs, tier) => {
          if (fpsBadgeTextRef.current) {
            const tierTag = tier === 'balanced-swiftshader' ? 'SW' : 'GPU';
            fpsBadgeTextRef.current.textContent = `${fps} FPS · ${workMs.toFixed(1)}ms | ${tierTag}`;
          }
          inspectorRef.current?.recordFrame(workMs);
        },
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    const { renderer, registry } = runtime;
    const isSwiftShader = runtime.renderTier === 'balanced-swiftshader';
    const anisotropy = isSwiftShader ? 1 : 4;

    // 1. Procedural PMREM Studio IBL Rigs (Halogen Bay / Daylight D65 / FLIR Thermal)
    const pmremHalogen = registry.track(new WarmHalogenBayPMREM(renderer));
    const pmremDaylight = registry.track(new ClinicalDaylightPMREM(renderer));
    const pmremThermal = registry.track(new ObsidianLabPMREM(renderer));
    const pmremMap: Record<BayLightingMode, StudioPmremRig> = {
      halogen: pmremHalogen,
      daylight: pmremDaylight,
      thermal: pmremThermal,
    };

    // 2. Three-Point Directional + Hemisphere Lighting Rig (ZERO PointLights for SwiftShader speed!)
    const hemiLight = new THREE.HemisphereLight(0xffe9cc, 0x1c2028, 1.35);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xfff1dc, 2.65);
    keyLight.position.set(6.5, 12.2, 7.8);
    keyLight.castShadow = true;
    const shadowSize = isSwiftShader ? 512 : runtime.tierProfile.shadowMapSize;
    keyLight.shadow.mapSize.set(shadowSize, shadowSize);
    keyLight.shadow.camera.near = 1.0;
    keyLight.shadow.camera.far = 30.0;
    const d = 9.0;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const warmFillLight = new THREE.DirectionalLight(0xffb454, 1.05);
    warmFillLight.position.set(-7.5, 5.2, 6.2);
    scene.add(warmFillLight);

    const plasmaRimLight = new THREE.DirectionalLight(0x52b6ff, 1.15);
    plasmaRimLight.position.set(-8.2, 6.8, -5.8);
    scene.add(plasmaRimLight);

    stageHandlesRef.current = { scene, renderer, keyLight };

    // 3. Wave 11 Procedural PBR Material Kit (7 PBR stacks + 7 Live Custom GLSL Shaders!)
    const mats: AeroForgeMaterialKit = createAeroForgeMaterialKit(registry, isSwiftShader);
    const contactTex = registry.track(createContactShadowTexture());
    const bannerTex = registry.track(createGantryBannerTexture());
    const hazardTex = registry.track(createHazardCrateTexture(anisotropy));
    const smokeTex = registry.track(createSmokeParticleTexture());

    const hazardCrateMat = registry.track(
      new THREE.MeshStandardMaterial({
        map: hazardTex,
        roughness: 0.45,
        metalness: 0.18,
      }),
    );

    // 4. Industrial Epoxy Floor Slab with Normal + Roughness PBR Micro-Detail
    const epoxyStack = mats.pbrStacks[6];
    let floorTex = createFactoryFloorTexture(stateRef.current.bayLightingMode, anisotropy);
    const floorMat = registry.track(
      new THREE.MeshStandardMaterial({
        map: floorTex,
        normalMap: epoxyStack.normalMap,
        roughnessMap: epoxyStack.roughnessMap,
        metalnessMap: epoxyStack.metalnessMap,
        roughness: 0.44,
        metalness: 0.22,
      }),
    );
    floorMat.normalScale.set(0.18, 0.18);

    const floorMesh = new THREE.Mesh(registry.track(new THREE.PlaneGeometry(18, 14)), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // 5. Architectural Smart-Fab Bay Enclosure (Concrete Walls, Mezzanine Parallax, I-Beams, Bridge Crane)
    const bayEnclosure = buildAerospaceFabBayEnclosure(mats, bannerTex, registry);
    scene.add(bayEnclosure.group);

    // 6. Pickable Machine Registry for Raycasting
    const pickableTargets: THREE.Object3D[] = [];
    const registerPickable = (obj: THREE.Object3D, machineId: InspectableMachineId) => {
      obj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.userData.machineId = machineId;
        }
      });
      pickableTargets.push(obj);
    };

    // 7. Sculpted KR-60 6-Axis Industrial Robot + Plasma Laser Torch
    const kr60 = buildSculptedKr60Robot(mats, registry);
    scene.add(kr60.robotRoot);
    registerPickable(kr60.robotRoot, 'kr60-robot');

    // Auxiliary Right-Side Laser Seam Welding Jig
    const jigGroup = new THREE.Group();
    jigGroup.position.set(1.32, 0, -0.55);
    const jigPedestal = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.76, 0.84, 0.68)),
      mats.darkSteelMat,
    );
    jigPedestal.position.y = 0.42;
    jigPedestal.castShadow = true;
    jigPedestal.receiveShadow = true;
    jigGroup.add(jigPedestal);
    const jigTop = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.84, 0.06, 0.76)),
      mats.gunmetalMat,
    );
    jigTop.position.y = 0.87;
    jigGroup.add(jigTop);
    const jigSeam = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.38, 0.024, 0.032)),
      registry.track(new THREE.MeshBasicMaterial({ color: 0xf59e0b })),
    );
    jigSeam.position.set(0, 0.92, 0);
    jigGroup.add(jigSeam);
    scene.add(jigGroup);

    // 8. Sculpted 5-Axis CNC Machining Center (SectionCutawayGLSL + BayThermalFieldGLSL + PlasmaSparkArcGLSL)
    const cnc = buildSculptedCncCenter(mats, contactTex, registry);
    scene.add(cnc.cncRoot);
    registerPickable(cnc.cncRoot, 'cnc-mill');

    // 9. Automated 16-Tool HSK-63A Carousel + Shielding Gas Cylinders + Aerospace Staging Rack
    const atcStation = buildAtcAndGasStation(mats, registry);
    scene.add(atcStation.group);

    // 9b. Wave 18 Living World Actors: Lead Aerospace Quality Engineer at Glass Console,
    // Robotics Calibration Technician w/ Cyan Laser Metrology Scanner, & Test-Cell Effects (ZERO PointLights!)
    const livingActors = buildLivingFactoryActors(mats, contactTex, registry);
    scene.add(livingActors.root);

    // 10. Motorized Roller Conveyor (Instanced 28 Brushed-Aluminum Rollers -> 1 Draw Call!)
    const convGroup = new THREE.Group();
    convGroup.position.set(0, 0, FACTORY_LAYOUT.conveyorZ);
    const convLength = 9.4;

    const railGeo = registry.track(new THREE.BoxGeometry(convLength, 0.14, 0.08));
    for (const rz of [0.42, -0.42]) {
      const rail = new THREE.Mesh(railGeo, mats.darkSteelMat);
      rail.position.set(0, 0.75, rz);
      rail.castShadow = true;
      convGroup.add(rail);
    }

    const guideA = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(convLength - 0.4, 0.035, 0.025)),
      mats.safetyAmberMat,
    );
    guideA.position.set(0, 0.84, 0.39);
    convGroup.add(guideA);

    const guideB = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(6.8, 0.035, 0.025)),
      mats.safetyAmberMat,
    );
    guideB.position.set(-1.1, 0.84, -0.39);
    convGroup.add(guideB);

    // Instanced conveyor support legs (10 legs -> 1 draw call)
    const legGeo = registry.track(new THREE.BoxGeometry(0.08, 0.74, 0.08));
    const legXs = [-4.3, -1.8, 0.6, 2.9, 4.35];
    const legInst = new THREE.InstancedMesh(legGeo, mats.darkSteelMat, legXs.length * 2);
    legInst.castShadow = true;
    const dummy = new THREE.Object3D();
    let legIdx = 0;
    for (const lx of legXs) {
      for (const lz of [-0.38, 0.38]) {
        dummy.position.set(lx, 0.37, lz);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        legInst.setMatrixAt(legIdx++, dummy.matrix);
      }
    }
    legInst.instanceMatrix.needsUpdate = true;
    convGroup.add(legInst);

    // Instanced 28 Spinning Brushed-Aluminum Rollers (1 draw call!)
    const rollerCount = 28;
    const rollerGeo = registry.track(new THREE.CylinderGeometry(0.044, 0.044, 0.74, 18));
    rollerGeo.rotateX(Math.PI / 2);
    const rollerInst = new THREE.InstancedMesh(rollerGeo, mats.brushedAlumMat, rollerCount);
    const rollerXs: number[] = [];
    for (let i = 0; i < rollerCount; i += 1) {
      const rx = -4.45 + (i / (rollerCount - 1)) * 8.4;
      rollerXs.push(rx);
      dummy.position.set(rx, 0.76, 0);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rollerInst.setMatrixAt(i, dummy.matrix);
    }
    rollerInst.instanceMatrix.needsUpdate = true;
    convGroup.add(rollerInst);

    // Pickup Photo-Eye Sensor & Outbound Pallet Platform
    const sensorPost = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.06, 0.24, 0.06)),
      mats.safetyAmberMat,
    );
    sensorPost.position.set(FACTORY_LAYOUT.conveyorPickupX, 0.92, 0.44);
    convGroup.add(sensorPost);

    const outPalletBase = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.76, 0.08, 0.78)),
      mats.palletWoodMat,
    );
    outPalletBase.position.set(FACTORY_LAYOUT.outboundPalletX, 0.78, 0);
    outPalletBase.receiveShadow = true;
    convGroup.add(outPalletBase);
    scene.add(convGroup);

    // 11. Optical Vision QA Arch (BayLaserGridFloorGLSL:curtain) + Pneumatic Reject Pusher
    const visionGateRoot = new THREE.Group();
    scene.add(visionGateRoot);

    const qaX = FACTORY_LAYOUT.visionArchX;
    const qaZ = FACTORY_LAYOUT.conveyorZ;

    const pillarGeo = registry.track(new THREE.BoxGeometry(0.24, 1.95, 0.18));
    for (const pz of [qaZ + 0.56, qaZ - 0.56]) {
      const pillar = new THREE.Mesh(pillarGeo, mats.gunmetalMat);
      pillar.position.set(qaX, 0.975, pz);
      pillar.castShadow = true;
      visionGateRoot.add(pillar);
    }

    const qaHeader = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.56, 0.34, 1.36)),
      mats.darkSteelMat,
    );
    qaHeader.position.set(qaX, 1.92, qaZ);
    qaHeader.castShadow = true;
    visionGateRoot.add(qaHeader);

    // Twin Industrial GigE Machine-Vision Cameras
    const camGeo = registry.track(new THREE.CylinderGeometry(0.06, 0.075, 0.16, 14));
    const camRingGeo = registry.track(new THREE.TorusGeometry(0.065, 0.014, 10, 20));
    const camRingMat = registry.track(new THREE.MeshBasicMaterial({ color: 0x10b981 }));
    for (const cz of [-0.18, 0.18]) {
      const camBody = new THREE.Mesh(camGeo, mats.robotServoMat);
      camBody.position.set(qaX, 1.68, qaZ + cz);
      visionGateRoot.add(camBody);

      const ringLed = new THREE.Mesh(camRingGeo, camRingMat);
      ringLed.rotation.x = Math.PI / 2;
      ringLed.position.set(qaX, 1.6, qaZ + cz);
      visionGateRoot.add(ringLed);
    }

    // Sweeping Emerald/Crimson Optical QA Laser Curtain (BayLaserGridFloorGLSL:curtain!)
    const laserCurtain = new THREE.Mesh(
      registry.track(new THREE.PlaneGeometry(0.86, 1.02)),
      mats.opticalCurtainMat,
    );
    laserCurtain.rotation.y = Math.PI / 2;
    laserCurtain.position.set(qaX, 1.24, qaZ);
    visionGateRoot.add(laserCurtain);

    const qaBeaconMat = registry.track(new THREE.MeshBasicMaterial({ color: 0x10b981 }));
    const qaBeaconMesh = new THREE.Mesh(
      registry.track(new THREE.CylinderGeometry(0.085, 0.095, 0.2, 16)),
      qaBeaconMat,
    );
    qaBeaconMesh.position.set(qaX, 2.18, qaZ);
    visionGateRoot.add(qaBeaconMesh);

    // Pneumatic Reject Pusher Ram + Scrap Chute + Scrap Bin
    const rejX = FACTORY_LAYOUT.rejectPusherX;
    const pistonMount = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.28, 0.88, 0.26)),
      mats.darkSteelMat,
    );
    pistonMount.position.set(rejX, 0.44, qaZ + 0.62);
    pistonMount.castShadow = true;
    visionGateRoot.add(pistonMount);

    const pneumaticCylinder = new THREE.Mesh(
      registry.track(new THREE.CylinderGeometry(0.082, 0.082, 0.56, 16)),
      mats.pusherRedMat,
    );
    pneumaticCylinder.rotation.x = Math.PI / 2;
    pneumaticCylinder.position.set(rejX, 0.92, qaZ + 0.72);
    visionGateRoot.add(pneumaticCylinder);

    const rejectRamGroup = new THREE.Group();
    rejectRamGroup.position.set(rejX, 0.92, qaZ + 0.44);
    const ramRod = new THREE.Mesh(
      registry.track(new THREE.CylinderGeometry(0.028, 0.028, 0.78, 12)),
      mats.brushedAlumMat,
    );
    ramRod.rotation.x = Math.PI / 2;
    ramRod.position.z = 0.26;
    rejectRamGroup.add(ramRod);

    const ramPaddle = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.32, 0.16, 0.05)),
      mats.pusherRedMat,
    );
    ramPaddle.position.z = -0.06;
    rejectRamGroup.add(ramPaddle);
    visionGateRoot.add(rejectRamGroup);

    const rejectBeaconMat = registry.track(new THREE.MeshBasicMaterial({ color: 0x450a0a }));
    const rejectBeacon = new THREE.Mesh(
      registry.track(new THREE.SphereGeometry(0.065, 12, 12)),
      rejectBeaconMat,
    );
    rejectBeacon.position.set(rejX, 1.08, qaZ + 0.72);
    visionGateRoot.add(rejectBeacon);

    const chuteBed = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.54, 0.04, 0.92)),
      mats.gunmetalMat,
    );
    chuteBed.position.set(rejX, 0.58, qaZ - 0.78);
    chuteBed.rotation.x = 0.44;
    visionGateRoot.add(chuteBed);

    const binX = FACTORY_LAYOUT.scrapBinPos.x;
    const binZ = FACTORY_LAYOUT.scrapBinPos.z;
    const binBox = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.86, 0.42, 0.72)),
      mats.darkSteelMat,
    );
    binBox.position.set(binX, 0.22, binZ);
    binBox.castShadow = true;
    visionGateRoot.add(binBox);

    const binRim = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.9, 0.045, 0.76)),
      mats.pusherRedMat,
    );
    binRim.position.set(binX, 0.45, binZ);
    visionGateRoot.add(binRim);
    registerPickable(visionGateRoot, 'vision-gate');

    // 12. Sculpted Aerospace Workpiece Pool (Raw Billet -> Milled Titanium Turbine Bracket)
    const workpieceGroup = new THREE.Group();
    scene.add(workpieceGroup);
    const wpPocketMat = registry.track(
      new THREE.MeshStandardMaterial({ color: 0x161920, metalness: 0.74, roughness: 0.36 }),
    );
    const wpCrackMat = registry.track(new THREE.MeshBasicMaterial({ color: 0xff2b2b }));

    interface WorkpiecePoolItem {
      root: THREE.Group;
      rawGroup: THREE.Group;
      machinedGroup: THREE.Group;
      crackMarker: THREE.Mesh;
      rawMat: THREE.MeshStandardMaterial;
      machinedMat: THREE.MeshStandardMaterial;
    }

    const workpiecePool: WorkpiecePoolItem[] = [];
    for (let i = 0; i < 16; i += 1) {
      const rawMat = registry.track(
        new THREE.MeshStandardMaterial({
          color: 0x9aa4b2,
          metalness: 0.65,
          roughness: 0.42,
        }),
      );
      const machinedMat = registry.track(
        new THREE.MeshStandardMaterial({
          color: 0xe2e8f0,
          metalness: 0.92,
          roughness: 0.16,
        }),
      );
      const pair = createSculptedWorkpiecePair(rawMat, machinedMat, wpPocketMat, wpCrackMat, registry);
      pair.root.visible = false;
      workpieceGroup.add(pair.root);
      workpiecePool.push({ ...pair, rawMat, machinedMat });
    }

    // 13. 160 Ballistic Incandescent Spark Streaks + Overheat Smoke Plume
    const sparkPositions = new Float32Array(SPARK_POOL_SIZE * 2 * 3);
    const sparkColors = new Float32Array(SPARK_POOL_SIZE * 2 * 3);
    const sparkGeo = registry.track(new THREE.BufferGeometry());
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3));
    const sparkLines = new THREE.LineSegments(
      sparkGeo,
      registry.track(
        new THREE.LineBasicMaterial({
          vertexColors: true,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    sparkLines.frustumCulled = false;
    scene.add(sparkLines);

    const sparkPointPos = new Float32Array(SPARK_POOL_SIZE * 3);
    const sparkPointColors = new Float32Array(SPARK_POOL_SIZE * 3);
    const sparkPointGeo = registry.track(new THREE.BufferGeometry());
    sparkPointGeo.setAttribute('position', new THREE.BufferAttribute(sparkPointPos, 3));
    sparkPointGeo.setAttribute('color', new THREE.BufferAttribute(sparkPointColors, 3));
    const sparkPoints = new THREE.Points(
      sparkPointGeo,
      registry.track(
        new THREE.PointsMaterial({
          size: 0.1,
          vertexColors: true,
          transparent: true,
          opacity: 0.95,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      ),
    );
    sparkPoints.frustumCulled = false;
    scene.add(sparkPoints);

    const smokePositions = new Float32Array(SMOKE_POOL_SIZE * 3);
    const smokeGeo = registry.track(new THREE.BufferGeometry());
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePositions, 3));
    const smokeMat = registry.track(
      new THREE.PointsMaterial({
        size: 0.72,
        map: smokeTex,
        color: 0x3b4252,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    );
    const smokePoints = new THREE.Points(smokeGeo, smokeMat);
    smokePoints.frustumCulled = false;
    smokePoints.visible = false;
    scene.add(smokePoints);

    // 14. Two Sculpted Autonomous AGV Forklifts + Glowing A* Path Tubes + Shared Pallet Obstacles
    const agv1Mesh = buildSculptedAgvForklift(0x38bdf8, 'agv-01', mats, contactTex, registry);
    scene.add(agv1Mesh.agv);
    pickableTargets.push(agv1Mesh.agv);

    const agv2Mesh = buildSculptedAgvForklift(0x10b981, 'agv-02', mats, contactTex, registry);
    scene.add(agv2Mesh.agv);
    pickableTargets.push(agv2Mesh.agv);

    const obstaclesGroup = new THREE.Group();
    scene.add(obstaclesGroup);
    const agvPathsGroup = new THREE.Group();
    scene.add(agvPathsGroup);

    const sharedDeckGeo = registry.track(new THREE.BoxGeometry(0.46, 0.05, 0.46));
    const sharedCrateGeo = registry.track(new THREE.BoxGeometry(0.42, 0.36, 0.42));
    const sharedLidGeo = registry.track(new THREE.BoxGeometry(0.44, 0.032, 0.44));
    const sharedBeadGeo = registry.track(new THREE.SphereGeometry(0.08, 10, 10));
    const sharedGoalGeo = registry.track(new THREE.RingGeometry(0.18, 0.28, 24));
    sharedGoalGeo.rotateX(-Math.PI / 2);

    const pathMatCyan = registry.track(
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.9 }),
    );
    const pathMatEmerald = registry.track(
      new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.9 }),
    );

    // Instanced Safety Pallet Obstacles (max 64 pallets -> ONLY 3 draw calls total!)
    const MAX_OBS = 64;
    const obsDeckInst = new THREE.InstancedMesh(sharedDeckGeo, mats.palletWoodMat, MAX_OBS);
    const obsCrateInst = new THREE.InstancedMesh(sharedCrateGeo, hazardCrateMat, MAX_OBS);
    const obsLidInst = new THREE.InstancedMesh(sharedLidGeo, mats.darkSteelMat, MAX_OBS);
    obsCrateInst.castShadow = true;
    obsDeckInst.count = 0;
    obsCrateInst.count = 0;
    obsLidInst.count = 0;
    obstaclesGroup.add(obsDeckInst, obsCrateInst, obsLidInst);

    // Instanced A* Waypoint Beads (1 draw call per AGV instead of 20+!)
    const MAX_BEADS = 48;
    const beadInstCyan = new THREE.InstancedMesh(sharedBeadGeo, pathMatCyan, MAX_BEADS);
    const beadInstEmerald = new THREE.InstancedMesh(sharedBeadGeo, pathMatEmerald, MAX_BEADS);
    beadInstCyan.count = 0;
    beadInstEmerald.count = 0;
    scene.add(beadInstCyan, beadInstEmerald);

    const instDummy = new THREE.Object3D();

    const rebuildObstacleMeshes = (sim: FactorySimulationState) => {
      let idx = 0;
      for (const key of sim.obstacles) {
        if (idx >= MAX_OBS) break;
        const { col, row } = parseCellKey(key);
        const wPos = gridToWorld(col, row, sim.gridConfig);
        instDummy.rotation.set(0, 0, 0);
        instDummy.scale.set(1, 1, 1);

        instDummy.position.set(wPos.x, 0.04, wPos.z);
        instDummy.updateMatrix();
        obsDeckInst.setMatrixAt(idx, instDummy.matrix);

        instDummy.position.set(wPos.x, 0.25, wPos.z);
        instDummy.updateMatrix();
        obsCrateInst.setMatrixAt(idx, instDummy.matrix);

        instDummy.position.set(wPos.x, 0.44, wPos.z);
        instDummy.updateMatrix();
        obsLidInst.setMatrixAt(idx, instDummy.matrix);
        idx += 1;
      }
      obsDeckInst.count = idx;
      obsCrateInst.count = idx;
      obsLidInst.count = idx;
      obsDeckInst.visible = idx > 0;
      obsCrateInst.visible = idx > 0;
      obsLidInst.visible = idx > 0;
      obsDeckInst.instanceMatrix.needsUpdate = true;
      obsCrateInst.instanceMatrix.needsUpdate = true;
      obsLidInst.instanceMatrix.needsUpdate = true;
      runtime.invalidateShadows();
    };

    const dynamicPathGeos: THREE.BufferGeometry[] = [];
    const rebuildAgvPathMeshes = (sim: FactorySimulationState) => {
      while (agvPathsGroup.children.length > 0) {
        agvPathsGroup.remove(agvPathsGroup.children[0]);
      }
      for (const g of dynamicPathGeos) g.dispose();
      dynamicPathGeos.length = 0;

      const routeMats = [pathMatCyan, pathMatEmerald];
      const beadInsts = [beadInstCyan, beadInstEmerald];
      sim.agvs.forEach((agv, idx) => {
        const bInst = beadInsts[idx];
        if (agv.worldPath.length < 2) {
          bInst.count = 0;
          bInst.visible = false;
          return;
        }
        const pts = agv.worldPath.map((p) => new THREE.Vector3(p.x, 0.06 + idx * 0.012, p.z));
        const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.14);
        const tubeGeo = new THREE.TubeGeometry(curve, Math.max(16, pts.length * 5), 0.06, 8, false);
        dynamicPathGeos.push(tubeGeo);
        agvPathsGroup.add(new THREE.Mesh(tubeGeo, routeMats[idx]));

        let bCount = 0;
        for (let k = 1; k < pts.length - 1 && bCount < MAX_BEADS; k += 2) {
          instDummy.position.copy(pts[k]);
          instDummy.rotation.set(0, 0, 0);
          instDummy.scale.set(1, 1, 1);
          instDummy.updateMatrix();
          bInst.setMatrixAt(bCount++, instDummy.matrix);
        }
        bInst.count = bCount;
        bInst.visible = bCount > 0;
        bInst.instanceMatrix.needsUpdate = true;

        const goalPt = pts[pts.length - 1];
        const disc = new THREE.Mesh(sharedGoalGeo, routeMats[idx]);
        disc.position.set(goalPt.x, 0.036, goalPt.z);
        agvPathsGroup.add(disc);
      });
    };

    // 15. Interactive Floor Rings, Obstacle Ghost & Robot IK Envelope
    const hoverRing = new THREE.Mesh(
      registry.track(new THREE.RingGeometry(0.92, 1.0, 48)),
      registry.track(
        new THREE.MeshBasicMaterial({
          color: 0xf59e0b,
          transparent: true,
          opacity: 0.72,
          side: THREE.DoubleSide,
        }),
      ),
    );
    hoverRing.rotation.x = -Math.PI / 2;
    hoverRing.visible = false;
    scene.add(hoverRing);

    const selectedRing = new THREE.Mesh(
      registry.track(new THREE.RingGeometry(0.9, 1.02, 48)),
      registry.track(
        new THREE.MeshBasicMaterial({
          color: 0x38bdf8,
          transparent: true,
          opacity: 0.85,
          side: THREE.DoubleSide,
        }),
      ),
    );
    selectedRing.rotation.x = -Math.PI / 2;
    selectedRing.visible = false;
    scene.add(selectedRing);

    const obstacleGhostMat = registry.track(
      new THREE.MeshBasicMaterial({ color: 0xf59e0b, transparent: true, opacity: 0.42 }),
    );
    const obstacleGhost = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.46, 0.42, 0.46)),
      obstacleGhostMat,
    );
    obstacleGhost.visible = false;
    scene.add(obstacleGhost);

    const envRadiusWorld = (FACTORY_LAYOUT.maxSafeReachMm / 1000) * FACTORY_LAYOUT.robotScale;
    const ikEnvelopeGroup = new THREE.Group();
    const ikCyl = new THREE.Mesh(
      registry.track(new THREE.CylinderGeometry(envRadiusWorld, envRadiusWorld, 1.65, 42, 1, true)),
      registry.track(
        new THREE.MeshBasicMaterial({
          color: 0x10b981,
          transparent: true,
          opacity: 0.08,
          side: THREE.DoubleSide,
          depthWrite: false,
        }),
      ),
    );
    ikCyl.position.y = 0.85;
    ikEnvelopeGroup.add(ikCyl);
    const ikRing = new THREE.Mesh(
      registry.track(new THREE.TorusGeometry(envRadiusWorld, 0.018, 8, 48)),
      registry.track(new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.65 })),
    );
    ikRing.rotation.x = Math.PI / 2;
    ikRing.position.y = 1.66;
    ikEnvelopeGroup.add(ikRing);
    ikEnvelopeGroup.visible = false;
    scene.add(ikEnvelopeGroup);

    const reticleGroup = new THREE.Group();
    const reticleSphereMat = registry.track(
      new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.9 }),
    );
    reticleGroup.add(new THREE.Mesh(registry.track(new THREE.SphereGeometry(0.08, 14, 14)), reticleSphereMat));
    const reticleRingA = new THREE.Mesh(
      registry.track(new THREE.TorusGeometry(0.16, 0.012, 8, 28)),
      reticleSphereMat,
    );
    reticleGroup.add(reticleRingA);
    reticleGroup.visible = false;
    scene.add(reticleGroup);

    // 16. Lighting & Cutaway Mode Switcher (Cleanly updates PMREM, floor texture, sky, exposure, cutaway!)
    const applyBayLighting = (mode: BayLightingMode, cutaway: boolean) => {
      pmremMap[mode].applyToScene(scene);

      const nextTex = createFactoryFloorTexture(mode, anisotropy);
      floorTex.dispose();
      floorTex = nextTex;
      floorMat.map = floorTex;
      floorMat.roughness = mode === 'thermal' ? 0.86 : mode === 'daylight' ? 0.42 : 0.44;
      floorMat.metalness = mode === 'thermal' ? 0.05 : mode === 'daylight' ? 0.18 : 0.24;
      floorMat.needsUpdate = true;

      if (mode === 'daylight') {
        scene.background = new THREE.Color(0xcbd3dd);
        scene.fog = new THREE.FogExp2(0xcbd3dd, 0.012);
        renderer.toneMappingExposure = 1.24;
        hemiLight.color.setHex(0xffffff);
        hemiLight.groundColor.setHex(0x6b7280);
        hemiLight.intensity = 1.9;
        keyLight.color.setHex(0xfffaf0);
        keyLight.intensity = 3.15;
        warmFillLight.color.setHex(0xdbeafe);
        warmFillLight.intensity = 1.1;
        plasmaRimLight.color.setHex(0x93c5fd);
        plasmaRimLight.intensity = 0.85;
        mats.concreteWallMat.color.setHex(0x9ea5b0);
        mats.mezzanineParallaxMat.uniforms.uNightWarmth.value = 0.25;
      } else if (mode === 'thermal') {
        scene.background = new THREE.Color(0x070416);
        scene.fog = new THREE.FogExp2(0x070416, 0.018);
        renderer.toneMappingExposure = 1.15;
        hemiLight.color.setHex(0x4c1d95);
        hemiLight.groundColor.setHex(0x09061e);
        hemiLight.intensity = 0.85;
        keyLight.color.setHex(0xe9d5ff);
        keyLight.intensity = 1.25;
        warmFillLight.color.setHex(0xf97316);
        warmFillLight.intensity = 0.85;
        plasmaRimLight.color.setHex(0x38bdf8);
        plasmaRimLight.intensity = 0.7;
        mats.concreteWallMat.color.setHex(0x161036);
        mats.mezzanineParallaxMat.uniforms.uNightWarmth.value = 0.45;
      } else {
        // Warm Graphite-Charcoal & KUKA Safety-Amber Halogen Bay (Default Hero!)
        scene.background = new THREE.Color(0x17191e);
        scene.fog = new THREE.FogExp2(0x17191e, 0.013);
        renderer.toneMappingExposure = 1.16;
        hemiLight.color.setHex(0xffebd2);
        hemiLight.groundColor.setHex(0x1f2229);
        hemiLight.intensity = 1.45;
        keyLight.color.setHex(0xfff0d9);
        keyLight.intensity = 2.75;
        warmFillLight.color.setHex(0xffb454);
        warmFillLight.intensity = 1.05;
        plasmaRimLight.color.setHex(0x52b6ff);
        plasmaRimLight.intensity = 1.18;
        mats.concreteWallMat.color.setHex(0x5c6270);
        mats.mezzanineParallaxMat.uniforms.uNightWarmth.value = 0.88;
      }

      const enableCut = cutaway || mode === 'thermal';
      cnc.roofAccessoryGroup.visible = !enableCut;
      updateSectionCutawayUniforms(mats.cncCutawayMat, enableCut ? 1.56 : 5.5, enableCut);
      runtime.invalidateShadows();
    };

    lightingHandlerRef.current = applyBayLighting;
    applyBayLighting(stateRef.current.bayLightingMode, stateRef.current.cutawayActive);

    // 17. Direct 3D Raycasting, Orbit Controls & Dynamic HoverCalloutManager
    const calloutManager = new HoverCalloutManager();
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ikWorkPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.96);
    const rayHitPoint = new THREE.Vector3();

    let isDragging = false;
    let isPanning = false;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastX = 0;
    let lastY = 0;
    let lastRaycastMs = 0;
    let localHoveredMachine: InspectableMachineId | null = null;
    let prevHoveredMachine: InspectableMachineId | null = null;
    const activePointers = new Map<number, { x: number; y: number }>();
    let lastPinchDist = 0;
    const orbitScratchVec = new THREE.Vector3();
    const panRightVec = new THREE.Vector3();
    const panUpVec = new THREE.Vector3();
    const panDeltaVec = new THREE.Vector3();

    const applyBayCutaway = (cx: number, cy: number, cz: number) => {
      const vis = computeFabBayCutawayVisibility(cx, cy, cz);
      bayEnclosure.cutawayWings.backWallGroup.visible = vis.showBackWall;
      bayEnclosure.cutawayWings.leftWallGroup.visible = vis.showLeftWall;
      bayEnclosure.cutawayWings.rightWallGroup.visible = vis.showRightWall;
      bayEnclosure.cutawayWings.overheadRigGroup.visible = vis.showOverheadRig;
    };
    applyBayCutaway(camera.position.x, camera.position.y, camera.position.z);

    const applyCameraZoom = (deltaRadius: number) => {
      stopGuidedTourQuietly();
      camControlRef.current.isUserOrbiting = true;
      orbitScratchVec.copy(camera.position).sub(camControlRef.current.currentLook);
      const sp = camControlRef.current.spherical.setFromVector3(orbitScratchVec);
      sp.radius = Math.min(18.0, Math.max(2.6, sp.radius + deltaRadius));
      orbitScratchVec.setFromSpherical(sp);
      camera.position.copy(camControlRef.current.currentLook).add(orbitScratchVec);
      camera.lookAt(camControlRef.current.currentLook);
      applyBayCutaway(camera.position.x, camera.position.y, camera.position.z);
    };
    zoomHandlerRef.current = applyCameraZoom;

    const updateNdc = (e: PointerEvent) => {
      const rect = cachedRect ?? (cachedRect = renderer.domElement.getBoundingClientRect());
      pointerNdc.x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / Math.max(1, rect.height)) * 2 + 1;
    };

    const raycastMachine = (): InspectableMachineId | null => {
      raycaster.setFromCamera(pointerNdc, camera);
      const hits = raycaster.intersectObjects(pickableTargets, true);
      for (const hit of hits) {
        const mid = hit.object.userData.machineId as InspectableMachineId | undefined;
        if (mid) return mid;
      }
      return null;
    };

    const onContextMenu = (e: MouseEvent) => {
      e.preventDefault();
    };

    const onPointerDown = (e: PointerEvent) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        lastPinchDist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        isDragging = false;
        isPanning = false;
        renderer.domElement.setPointerCapture(e.pointerId);
        return;
      }
      if (e.button !== 0 && e.button !== 1 && e.button !== 2) return;
      isDragging = true;
      isPanning = e.button === 2 || e.button === 1 || e.shiftKey;
      cachedRect = renderer.domElement.getBoundingClientRect();
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      orbitScratchVec.copy(camera.position).sub(camControlRef.current.currentLook);
      camControlRef.current.spherical.setFromVector3(orbitScratchVec);
      renderer.domElement.style.cursor = 'grabbing';
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (activePointers.has(e.pointerId)) {
        activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      }
      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[1].x - pts[0].x, pts[1].y - pts[0].y);
        if (lastPinchDist > 0) {
          applyCameraZoom((lastPinchDist - dist) * 0.025);
        }
        lastPinchDist = dist;
        return;
      }

      if (isDragging) {
        const moveDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
        if (moveDist > 3) {
          stopGuidedTourQuietly();
          camControlRef.current.isUserOrbiting = true;
          const dx = e.clientX - lastX;
          const dy = e.clientY - lastY;
          if (isPanning) {
            const panScale = camControlRef.current.spherical.radius * 0.0014;
            panRightVec.setFromMatrixColumn(camera.matrixWorld, 0).normalize();
            panUpVec.setFromMatrixColumn(camera.matrixWorld, 1).normalize();
            panDeltaVec
              .copy(panRightVec)
              .multiplyScalar(-dx * panScale)
              .addScaledVector(panUpVec, dy * panScale);
            const look = camControlRef.current.currentLook;
            const prevX = look.x;
            const prevY = look.y;
            const prevZ = look.z;
            look.x = Math.max(-5.5, Math.min(5.5, look.x + panDeltaVec.x));
            look.y = Math.max(0.25, Math.min(2.8, look.y + panDeltaVec.y));
            look.z = Math.max(-3.0, Math.min(5.5, look.z + panDeltaVec.z));
            camera.position.x += look.x - prevX;
            camera.position.y += look.y - prevY;
            camera.position.z += look.z - prevZ;
            camera.lookAt(look);
          } else {
            const sp = camControlRef.current.spherical;
            sp.theta -= dx * 0.0072;
            sp.phi = Math.min(Math.PI * 0.48, Math.max(0.10, sp.phi - dy * 0.0060));
            orbitScratchVec.setFromSpherical(sp);
            camera.position.copy(camControlRef.current.currentLook).add(orbitScratchVec);
            camera.lookAt(camControlRef.current.currentLook);
          }
          applyBayCutaway(camera.position.x, camera.position.y, camera.position.z);
        }
        lastX = e.clientX;
        lastY = e.clientY;
        return;
      }

      const nowMs = performance.now();
      if (nowMs - lastRaycastMs < 46) {
        return;
      }
      lastRaycastMs = nowMs;

      updateNdc(e);
      const mode = stateRef.current.floorMode;

      if (mode === 'inspect') {
        obstacleGhost.visible = false;
        const hitId = raycastMachine();
        localHoveredMachine = hitId;
        if (hitId !== prevHoveredMachine) {
          prevHoveredMachine = hitId;
          renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
        }
      } else if (mode === 'obstacle') {
        localHoveredMachine = null;
        prevHoveredMachine = null;
        raycaster.setFromCamera(pointerNdc, camera);
        const sim = simRef.current;
        if (sim && raycaster.ray.intersectPlane(floorPlane, rayHitPoint)) {
          const cell = worldToGrid(rayHitPoint.x, rayHitPoint.z, sim.gridConfig);
          if (cell) {
            const cPos = gridToWorld(cell.col, cell.row, sim.gridConfig);
            obstacleGhost.position.set(cPos.x, 0.21, cPos.z);
            obstacleGhost.visible = true;
            obstacleGhostMat.color.setHex(
              sim.obstacles.has(`${cell.col},${cell.row}`) ? 0xef4444 : 0xf59e0b,
            );
            renderer.domElement.style.cursor = 'crosshair';
            return;
          }
        }
        obstacleGhost.visible = false;
        renderer.domElement.style.cursor = 'grab';
      } else {
        obstacleGhost.visible = false;
        localHoveredMachine = null;
        prevHoveredMachine = null;
        renderer.domElement.style.cursor = 'crosshair';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) {
        lastPinchDist = 0;
      }
      const dragDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      const wasPrimaryClick = isDragging && !isPanning && dragDist < 6;
      isDragging = false;
      isPanning = false;
      renderer.domElement.style.cursor = stateRef.current.floorMode === 'inspect' ? 'grab' : 'crosshair';
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if pointer was not captured
      }

      if (wasPrimaryClick) {
        updateNdc(e);
        const mode = stateRef.current.floorMode;
        const sim = simRef.current;
        if (!sim) return;

        if (mode === 'inspect') {
          const hitId = raycastMachine();
          if (hitId) {
            setSelectedMachine(hitId);
            focusCameraOnMachine(hitId);
            syncHudDiscrete();
          }
        } else if (mode === 'obstacle') {
          raycaster.setFromCamera(pointerNdc, camera);
          if (raycaster.ray.intersectPlane(floorPlane, rayHitPoint)) {
            const cell = worldToGrid(rayHitPoint.x, rayHitPoint.z, sim.gridConfig);
            if (cell) {
              const res = toggleFloorObstacle(sim, cell.col, cell.row);
              if (res.changed) {
                obstaclesDirtyRef.current = true;
                pathsDirtyRef.current = true;
                syncHudDiscrete();
              }
            }
          }
        } else if (mode === 'command-ik') {
          raycaster.setFromCamera(pointerNdc, camera);
          if (raycaster.ray.intersectPlane(ikWorkPlane, rayHitPoint)) {
            commandRobotTarget3D(sim, {
              x: rayHitPoint.x,
              y: rayHitPoint.y,
              z: rayHitPoint.z,
            });
            syncHudDiscrete();
          }
        }
      }
    };

    // Field-Hardening Rule 12: NEVER hijack bare mouse wheel over 3D canvas!
    // Bare wheel scrolls page natively; only Ctrl/Meta/Alt + Wheel zooms the 3D camera.
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey || e.altKey)) {
        return;
      }
      e.preventDefault();
      applyCameraZoom(e.deltaY * 0.006);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('contextmenu', onContextMenu);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    // Initial build of obstacles & A* routes
    if (simRef.current) {
      rebuildObstacleMeshes(simRef.current);
      rebuildAgvPathMeshes(simRef.current);
      obstaclesDirtyRef.current = false;
      pathsDirtyRef.current = false;
    }

    let lastAgvPathSig = '';
    let domStatusTimer = 0;
    let lastRollerAngle = Number.NaN;
    let lastTourWallMs = performance.now();
    const rollerDummy = new THREE.Object3D();

    const getMachineFloorCenter = (
      id: InspectableMachineId,
      sim: FactorySimulationState,
    ): [number, number] => {
      if (id === 'kr60-robot') return [0, 0];
      if (id === 'cnc-mill') return [FACTORY_LAYOUT.cncHousingPos.x + 0.35, FACTORY_LAYOUT.cncHousingPos.z + 0.25];
      if (id === 'vision-gate') return [FACTORY_LAYOUT.visionArchX + 0.35, FACTORY_LAYOUT.conveyorZ];
      if (id === 'agv-01') return [sim.agvs[0].pos.x, sim.agvs[0].pos.z];
      return [sim.agvs[1].pos.x, sim.agvs[1].pos.z];
    };

    // 18. Start Zero-Allocation StudioStageRuntime Frame Loop (Zero React setState inside loop!)
    runtime.start((dt, elapsed, scratch) => {
      const s = stateRef.current;
      const sim = simRef.current;
      if (!sim) return;

      const simDt = s.simPaused ? 0 : dt;
      domStatusTimer += dt;

      // A. Step pure deterministic live factory simulation
      const externalOverride = s.robotMode !== 'auto' && sim.robotPhase !== 'command-ik-hold';
      if (simDt > 0) {
        stepFactorySimulation(sim, simDt, {
          activeFaults: s.activeFaults,
          externalRobotOverride: externalOverride,
          externalAngles: s.jointAngles,
        });
      }

      const pathSig = `${sim.agvs[0].waypointIndex}:${sim.agvs[0].path.length}|${sim.agvs[1].waypointIndex}:${sim.agvs[1].path.length}|${sim.obstacles.size}`;
      if (obstaclesDirtyRef.current) {
        rebuildObstacleMeshes(sim);
        obstaclesDirtyRef.current = false;
      }
      if (pathsDirtyRef.current || pathSig !== lastAgvPathSig) {
        rebuildAgvPathMeshes(sim);
        pathsDirtyRef.current = false;
        lastAgvPathSig = pathSig;
      }

      // B. Smooth camera preset glide OR Guided Cinematic Camera Tour
      const nowTourMs = performance.now();
      const rawTourWallSec = Math.min(0.18, Math.max(dt, (nowTourMs - lastTourWallMs) * 0.001));
      lastTourWallMs = nowTourMs;

      const tour = tourRef.current;
      if (tour && tour.active && !camControlRef.current.isUserOrbiting) {
        // Fixed-timestep substeps (<= 0.05s each, max 4 substeps) keep Tour gliding at real-time
        // speed on paced SwiftShader AND buttery C2-smooth at 60 FPS on hardware GPUs (0 allocs!)
        const substepBudget = s.simPaused ? 0 : rawTourWallSec;
        const steps = substepBudget > 0 ? Math.min(4, Math.max(1, Math.ceil(substepBudget / 0.05))) : 0;
        const stepDt = steps > 0 ? substepBudget / steps : 0;
        let stopChanged = false;
        let activeStop = getGuidedTourStopByIndex(tour.stopIndex);
        for (let k = 0; k < steps; k += 1) {
          const res = stepGuidedTourInPlace(tour, stepDt);
          if (res.stopChanged) stopChanged = true;
          activeStop = res.activeStop;
        }

        camControlRef.current.targetPos.set(tour.pos[0], tour.pos[1], tour.pos[2]);
        camControlRef.current.targetLook.set(tour.look[0], tour.look[1], tour.look[2]);
        camera.position.copy(camControlRef.current.targetPos);
        camControlRef.current.currentLook.copy(camControlRef.current.targetLook);
        camera.lookAt(camControlRef.current.currentLook);

        if (stopChanged) {
          const livingCur = livingDirectorRef.current;
          if (livingCur) {
            livingDirectorRef.current = selectLivingActivityPhase(
              livingCur,
              activeStop.linkedPhase,
              { disableAutoCycle: true },
            );
          }
          startTransition(() => {
            setTourStopIndex(tour.stopIndex);
            setActivityPhase(activeStop.linkedPhase);
            setActivityAutoCycle(false);
          });
        }
      } else if (!camControlRef.current.isUserOrbiting) {
        const alpha = dampFactor(5.5, dt);
        camera.position.lerp(camControlRef.current.targetPos, alpha);
        camControlRef.current.currentLook.lerp(camControlRef.current.targetLook, alpha);
        camera.lookAt(camControlRef.current.currentLook);
      }

      liveCameraPosRef.current[0] = camera.position.x;
      liveCameraPosRef.current[1] = camera.position.y;
      liveCameraPosRef.current[2] = camera.position.z;
      applyBayCutaway(camera.position.x, camera.position.y, camera.position.z);

      // C. Drive 6-Axis KR-60 Robot Kinematics + PlasmaSparkArcGLSL Weld Arc
      const a = sim.robotAngles;
      kr60.j1Group.rotation.y = a.j1 * DEG2RAD;
      kr60.j2Group.rotation.z = -a.j2 * DEG2RAD;
      kr60.j3Group.rotation.z = -(Math.PI / 2 + a.j3 * DEG2RAD);
      kr60.j4Group.rotation.z = -a.j4 * DEG2RAD;
      kr60.j5Group.rotation.y = a.j5 * DEG2RAD;

      const gripOffset = 0.026 + (a.gripper / 100) * 0.044;
      kr60.fingerLeft.position.x = -gripOffset;
      kr60.fingerRight.position.x = gripOffset;

      const showWeld = externalOverride && s.isWelding && !s.activeFaults['conveyor-jam'];
      kr60.weldArcGroup.visible = showWeld;
      updatePlasmaSparkArcUniforms(
        mats.plasmaWeldMat,
        elapsed,
        showWeld ? 1.45 : 0.4,
        elapsed * 4.5,
        s.thermalMode,
      );

      // D. CNC 5-Axis Spindle, Rotary Trunnion, ATC Carousel, Overhead Hoist, Andon & Living World Actors
      const livingDir = livingDirectorRef.current;
      if (livingDir && simDt > 0) {
        const { phaseChanged } = stepLivingActivityInPlace(livingDir, simDt);
        if (phaseChanged) {
          startTransition(() => {
            setActivityPhase(livingDir.activePhase);
          });
        }
      }
      const spindleBoost = livingDir ? livingDir.spindleSpeedMultiplier : 1.0;
      const thermalPhaseBoost = livingDir ? livingDir.thermalHaloLevel : 0;

      // Feed opt-in procedural Web Audio Smart Factory Foley (no-op when muted/silenced!)
      if (livingDir) {
        audioFoleyRef.current?.updateTelemetry(
          livingDir.activePhase,
          spindleBoost,
          sim.cncCuttingActive,
          elapsed,
        );
      }

      const isOverheat = s.activeFaults['spindle-overheat'] || s.activeFaults['bearing-crack'];
      const vibAmp = s.activeFaults['bearing-crack'] ? 0.024 : s.activeFaults['spindle-overheat'] ? 0.01 : 0;
      const jitterX = vibAmp > 0 ? Math.sin(elapsed * 92) * vibAmp : 0;
      const jitterZ = vibAmp > 0 ? Math.cos(elapsed * 108) * vibAmp : 0;

      cnc.spindleHeadGroup.position.set(jitterX, 1.7 - sim.cncSpindlePlunge01 * 0.24, jitterZ);
      cnc.spindleRotor.rotation.y += simDt * (sim.cncCuttingActive ? 26.0 : 5.0) * spindleBoost;
      cnc.rotaryTable.rotation.y += simDt * (sim.cncCuttingActive ? 2.2 : 0.25) * spindleBoost;
      cnc.impellerGroup.rotation.y += simDt * (sim.cncCuttingActive ? 5.8 : 1.15) * spindleBoost;
      cnc.impellerGroup.rotation.z = Math.sin(elapsed * 1.65) * ((s.cutawayActive || s.thermalMode) ? 0.14 : 0.05);
      cnc.impellerCutMat.color.setHex(
        s.thermalMode || sim.cncCuttingActive || thermalPhaseBoost > 0.5 ? 0xf97316 : 0x38bdf8,
      );
      cnc.impellerCutMat.opacity = (s.cutawayActive || s.thermalMode || thermalPhaseBoost > 0.5) ? 0.96 : 0.72;
      atcStation.carouselWheel.rotation.z += simDt * 0.18;
      bayEnclosure.hoistTrolley.position.x = -0.6 + Math.sin(elapsed * 0.22) * 1.4;

      // Keep cncFlashGroup live (blazing plasma cone during cutting / Machining phase, glowing pilot arc at standby)
      cnc.cncFlashGroup.visible = true;
      const machiningHot = sim.cncCuttingActive || thermalPhaseBoost > 0.55;
      const arcBoost = machiningHot ? 1.48 : 0.55;
      cnc.cncFlashCone.scale.setScalar(machiningHot ? 1.0 + 0.18 * Math.sin(elapsed * 36) : 0.48);
      cnc.cncFlashCore.scale.setScalar(machiningHot ? 0.92 + 0.3 * Math.sin(elapsed * 44) : 0.45);
      updatePlasmaSparkArcUniforms(
        mats.cncPlasmaConeMat,
        elapsed,
        arcBoost,
        elapsed * 6.2 + 1.1,
        s.thermalMode,
      );

      if (livingDir) {
        livingActors.update(livingDir, elapsed, simDt > 0 ? dt : 0, s.thermalMode, s.cutawayActive);
      }

      const blinkFast = Math.sin(elapsed * 11) > 0;
      const blinkMed = Math.sin(elapsed * 5) > 0;
      const isCrit = s.telemetry.statusLevel === 'critical';
      const isWarn = s.telemetry.statusLevel === 'warning';
      cnc.andonGreenMat.color.setHex(!isCrit && !isWarn ? 0x10b981 : 0x063526);
      cnc.andonAmberMat.color.setHex(isWarn && blinkMed ? 0xf59e0b : 0x3b2004);
      cnc.andonRedMat.color.setHex(isCrit && blinkFast ? 0xef4444 : 0x3f0a0a);

      // E. Update All Custom GLSL Shaders!
      const isThermal = s.thermalMode;
      const heatNormalized = Math.min(1, Math.max(0.18, (s.telemetry.spindleTempC - 40) / 90));
      updateBayThermalFieldUniforms(
        mats.thermalShroudMat,
        elapsed,
        isThermal ? Math.max(0.75, heatNormalized) : isOverheat ? 0.68 : 0.28,
        isThermal,
      );
      mats.mezzanineParallaxMat.uniforms.uNightWarmth.value =
        s.bayLightingMode === 'daylight' ? 0.25 : 0.88;
      updateVolumetricFieldUniforms(mats.safetyBarrierMat, elapsed, {
        stressScale: isOverheat ? 1.35 : 0.9,
      });

      const qaAlert = s.activeFaults['conveyor-jam'] || (!sim.visionLastPass && sim.visionFlashTimer > 0);
      updateBayLaserGridFloorUniforms(mats.opticalCurtainMat, elapsed, qaAlert ? 1.0 : 0.0);
      updateBayLaserGridFloorUniforms(
        mats.agvLidarFanMat,
        elapsed,
        sim.agvs[0].status === 'blocked' || sim.agvs[1].status === 'blocked' ? 1.0 : 0.0,
      );
      qaBeaconMat.color.setHex(qaAlert ? (blinkFast ? 0xef4444 : 0x7f1d1d) : 0x10b981);

      // F. Spin 28 Instanced Conveyor Rollers + Pneumatic Reject Ram (skip GPU upload if static)
      if (sim.rollerAngleRad !== lastRollerAngle) {
        lastRollerAngle = sim.rollerAngleRad;
        for (let i = 0; i < rollerCount; i += 1) {
          rollerDummy.position.set(rollerXs[i], 0.76, 0);
          rollerDummy.rotation.set(0, 0, -sim.rollerAngleRad);
          rollerDummy.scale.set(1, 1, 1);
          rollerDummy.updateMatrix();
          rollerInst.setMatrixAt(i, rollerDummy.matrix);
        }
        rollerInst.instanceMatrix.needsUpdate = true;
      }

      rejectRamGroup.position.z = qaZ + 0.44 - sim.rejectPistonExtension01 * 0.68;
      rejectBeaconMat.color.setHex(
        sim.rejectPistonExtension01 > 0.08 || qaAlert
          ? blinkFast
            ? 0xef4444
            : 0xf59e0b
          : 0x3f0a0a,
      );

      // G. Sync Live 3D Workpiece Pool
      for (let i = 0; i < workpiecePool.length; i += 1) {
        const slot = workpiecePool[i];
        const wp = sim.workpieces[i];
        if (!wp) {
          slot.root.visible = false;
          continue;
        }
        slot.root.visible = true;
        slot.root.position.set(wp.pos.x, wp.pos.y, wp.pos.z);
        slot.root.rotation.set(wp.rotX, wp.rotY, wp.rotZ);
        slot.rawGroup.visible = !wp.machined;
        slot.machinedGroup.visible = wp.machined;
        slot.crackMarker.visible = wp.machined && wp.isDefective;

        if (isThermal) {
          scratch.colorA.set(temperatureToIronbowHex(wp.tempC));
          slot.rawMat.color.copy(scratch.colorA);
          slot.rawMat.emissive.copy(scratch.colorA);
          slot.rawMat.emissiveIntensity = wp.tempC > 72 ? 0.95 : 0.36;
          slot.machinedMat.color.copy(scratch.colorA);
          slot.machinedMat.emissive.copy(scratch.colorA);
          slot.machinedMat.emissiveIntensity = wp.tempC > 72 ? 1.05 : 0.42;
        } else {
          slot.rawMat.color.setHex(0x9aa4b2);
          slot.rawMat.emissive.setHex(0x000000);
          slot.rawMat.emissiveIntensity = 0;
          slot.machinedMat.color.setHex(0xe2e8f0);
          if (wp.tempC > 92) {
            slot.machinedMat.emissive.setHex(0xff7a18);
            slot.machinedMat.emissiveIntensity = Math.min(0.6, (wp.tempC - 92) / 55);
          } else {
            slot.machinedMat.emissive.setHex(0x000000);
            slot.machinedMat.emissiveIntensity = 0;
          }
        }
      }

      // H. Update 160 Ballistic Spark Streaks & Overheat Smoke
      const posAttr = sparkGeo.getAttribute('position') as THREE.BufferAttribute;
      const colAttr = sparkGeo.getAttribute('color') as THREE.BufferAttribute;
      const ptPosAttr = sparkPointGeo.getAttribute('position') as THREE.BufferAttribute;
      const ptColAttr = sparkPointGeo.getAttribute('color') as THREE.BufferAttribute;

      for (let i = 0; i < SPARK_POOL_SIZE; i += 1) {
        const sp = sim.sparks[i];
        const vIdx = i * 6;
        const pIdx = i * 3;
        if (sp.active) {
          const life01 = Math.max(0, Math.min(1, sp.life / sp.maxLife));
          sparkPositions[vIdx] = sp.x;
          sparkPositions[vIdx + 1] = sp.y;
          sparkPositions[vIdx + 2] = sp.z;
          sparkPositions[vIdx + 3] = sp.x - sp.vx * 0.046;
          sparkPositions[vIdx + 4] = Math.max(0.02, sp.y - sp.vy * 0.046);
          sparkPositions[vIdx + 5] = sp.z - sp.vz * 0.046;

          const r = 1.0;
          const g = 0.48 + life01 * 0.5;
          const b = life01 > 0.65 ? (life01 - 0.65) * 2.4 : 0.05;
          sparkColors[vIdx] = r;
          sparkColors[vIdx + 1] = g;
          sparkColors[vIdx + 2] = b;
          sparkColors[vIdx + 3] = r * 0.9;
          sparkColors[vIdx + 4] = g * 0.45;
          sparkColors[vIdx + 5] = 0.02;

          sparkPointPos[pIdx] = sp.x;
          sparkPointPos[pIdx + 1] = sp.y;
          sparkPointPos[pIdx + 2] = sp.z;
          sparkPointColors[pIdx] = r;
          sparkPointColors[pIdx + 1] = g;
          sparkPointColors[pIdx + 2] = b;
        } else {
          sparkPositions[vIdx] = 0;
          sparkPositions[vIdx + 1] = -10;
          sparkPositions[vIdx + 2] = 0;
          sparkPositions[vIdx + 3] = 0;
          sparkPositions[vIdx + 4] = -10;
          sparkPositions[vIdx + 5] = 0;
          sparkPointPos[pIdx] = 0;
          sparkPointPos[pIdx + 1] = -10;
          sparkPointPos[pIdx + 2] = 0;
        }
      }
      posAttr.needsUpdate = true;
      colAttr.needsUpdate = true;
      ptPosAttr.needsUpdate = true;
      ptColAttr.needsUpdate = true;

      let anySmoke = false;
      const smkAttr = smokeGeo.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < SMOKE_POOL_SIZE; i += 1) {
        const sm = sim.smoke[i];
        const pIdx = i * 3;
        if (sm.active) {
          anySmoke = true;
          smokePositions[pIdx] = sm.x;
          smokePositions[pIdx + 1] = sm.y;
          smokePositions[pIdx + 2] = sm.z;
        } else {
          smokePositions[pIdx] = 0;
          smokePositions[pIdx + 1] = -10;
          smokePositions[pIdx + 2] = 0;
        }
      }
      smokePoints.visible = anySmoke;
      if (anySmoke) {
        smkAttr.needsUpdate = true;
        smokeMat.color.setHex(isThermal ? 0xf97316 : 0x2d323e);
      }

      // I. Drive Sculpted Autonomous AGVs
      agv1Mesh.agv.position.set(sim.agvs[0].pos.x, 0, sim.agvs[0].pos.z);
      agv1Mesh.agv.rotation.y = sim.agvs[0].yawRad;
      agv1Mesh.strobeMat.color.setHex(
        sim.agvs[0].status === 'blocked' ? (blinkFast ? 0xef4444 : 0x7f1d1d) : blinkMed ? 0xfbbf24 : 0x92400e,
      );
      agv1Mesh.lidarRing.rotation.z = elapsed * 4.5;

      agv2Mesh.agv.position.set(sim.agvs[1].pos.x, 0, sim.agvs[1].pos.z);
      agv2Mesh.agv.rotation.y = sim.agvs[1].yawRad;
      agv2Mesh.strobeMat.color.setHex(
        sim.agvs[1].status === 'blocked' ? (blinkFast ? 0xef4444 : 0x7f1d1d) : !blinkMed ? 0xfbbf24 : 0x92400e,
      );
      agv2Mesh.lidarRing.rotation.z = -elapsed * 4.5;

      // J. Interactive Hover/Selected Rings + Dynamic HoverCalloutManager (zero React setState!)
      if (localHoveredMachine && s.floorMode === 'inspect') {
        const [hx, hz] = getMachineFloorCenter(localHoveredMachine, sim);
        hoverRing.position.set(hx, 0.028, hz);
        hoverRing.scale.setScalar(MACHINE_FOCUS_VIEWS[localHoveredMachine].radius * (1 + 0.04 * Math.sin(elapsed * 7)));
        hoverRing.visible = true;
      } else {
        hoverRing.visible = false;
      }

      if (s.selectedMachine) {
        const [sx, sz] = getMachineFloorCenter(s.selectedMachine, sim);
        selectedRing.position.set(sx, 0.032, sz);
        selectedRing.scale.setScalar(MACHINE_FOCUS_VIEWS[s.selectedMachine].radius * 1.05);
        selectedRing.visible = true;
      } else {
        selectedRing.visible = false;
      }

      if (hoverPinElRef.current) {
        if (localHoveredMachine && s.floorMode === 'inspect' && !s.selectedMachine) {
          const meta = MACHINE_FOCUS_VIEWS[localHoveredMachine];
          const [mx, mz] = getMachineFloorCenter(localHoveredMachine, sim);
          const dynamicSub =
            localHoveredMachine === 'cnc-mill'
              ? `${s.telemetry.spindleTempC.toFixed(1)}°C · ${Math.round(sim.cncSpindleRpm)} RPM`
              : localHoveredMachine === 'kr60-robot'
                ? `${sim.robotPhase.toUpperCase()} · ${s.telemetry.motorLoadPct}% LOAD`
                : localHoveredMachine === 'vision-gate'
                  ? `YIELD ${s.telemetry.yieldPct.toFixed(1)}% · ${sim.passedCount} OK`
                  : `${sim.agvs[localHoveredMachine === 'agv-01' ? 0 : 1].status.toUpperCase()} · ${sim.obstacles.size} OBS`;

          const anchors: CalloutAnchor[] = [
            {
              id: localHoveredMachine,
              worldPos: [mx, meta.anchor[1], mz],
              title: s.lang === 'vi' ? meta.labelVi : meta.labelEn,
              subtitle: dynamicSub,
              widthPx: 196,
              heightPx: 44,
            },
          ];
          const pins = calloutManager.projectVisiblePins(
            anchors,
            { hoveredId: localHoveredMachine, selectedId: null },
            camera,
            container.clientWidth || 920,
            container.clientHeight || 720,
          );
          if (pins.length > 0) {
            const p = pins[0];
            hoverPinElRef.current.style.opacity = '1';
            hoverPinElRef.current.style.transform = `translate3d(${Math.round(p.cardX)}px, ${Math.round(p.cardY)}px, 0)`;
            if (hoverPinTitleRef.current) hoverPinTitleRef.current.textContent = p.title;
            if (hoverPinSubRef.current) hoverPinSubRef.current.textContent = p.subtitle ?? '';
          } else {
            hoverPinElRef.current.style.opacity = '0';
          }
        } else {
          hoverPinElRef.current.style.opacity = '0';
        }
      }

      ikEnvelopeGroup.visible = s.floorMode === 'command-ik';
      if (sim.commandIkTarget) {
        reticleGroup.visible = true;
        reticleGroup.position.set(
          sim.commandIkTarget.worldPos.x,
          sim.commandIkTarget.worldPos.y,
          sim.commandIkTarget.worldPos.z,
        );
        reticleRingA.rotation.y = elapsed * 2.8;
        reticleSphereMat.color.setHex(sim.commandIkTarget.reachable ? 0x10b981 : 0xf59e0b);
      } else {
        reticleGroup.visible = false;
      }

      // K. Real-Time FLIR Ironbow Thermal vs Studio PBR Materials
      const spindleT = Math.max(s.telemetry.spindleTempC, sim.cncCuttingActive ? 116 : 64);
      const bearingT = s.telemetry.bearingTempC;
      const weldT = showWeld || sim.cncCuttingActive ? 130 : 70;

      bayEnclosure.volumetricShaftMat.uniforms.uTime.value = elapsed;
      bayEnclosure.volumetricShaftMat.uniforms.uOpacity.value = isThermal
        ? 0.0
        : s.bayLightingMode === 'daylight'
          ? 0.048
          : 0.11;

      for (const item of mats.trackedMaterials) {
        if (isThermal) {
          let zoneTempC = 30;
          if (item.zone === 'cold') zoneTempC = 29;
          else if (item.zone === 'conveyor') zoneTempC = s.activeFaults['conveyor-jam'] ? 74 : 42;
          else if (item.zone === 'agv') zoneTempC = 52;
          else if (item.zone === 'warm-servo') zoneTempC = 64 + (s.activeFaults['grid-sag'] ? 16 : 0);
          else if (item.zone === 'bearing-joint') {
            zoneTempC = bearingT + (s.activeFaults['bearing-crack'] ? 44 : 10);
          } else if (item.zone === 'spindle-core') {
            zoneTempC = spindleT + (s.activeFaults['spindle-overheat'] ? 22 : 0);
          } else if (item.zone === 'weld-tip') {
            zoneTempC = weldT;
          }
          scratch.colorA.set(temperatureToIronbowHex(zoneTempC));
          item.mat.color.copy(scratch.colorA);
          item.mat.emissive.copy(scratch.colorA);
          item.mat.emissiveIntensity = zoneTempC > 75 ? 0.96 : 0.42;
          item.mat.metalness = 0.08;
          item.mat.roughness = 0.78;
        } else {
          item.mat.color.copy(item.baseColor);
          item.mat.emissive.copy(item.baseEmissive);
          item.mat.emissiveIntensity = item.baseEmissiveIntensity;
          item.mat.metalness = item.baseMetalness;
          item.mat.roughness = item.baseRoughness;

          if (item.zone === 'spindle-core' && (s.activeFaults['spindle-overheat'] || sim.cncCuttingActive)) {
            item.mat.emissive.setHex(s.activeFaults['spindle-overheat'] ? 0xef4444 : 0xf97316);
            item.mat.emissiveIntensity = s.activeFaults['spindle-overheat']
              ? 1.05 + 0.4 * Math.sin(elapsed * 10)
              : 0.42 + 0.22 * Math.sin(elapsed * 16);
          } else if (item.zone === 'bearing-joint' && s.activeFaults['bearing-crack']) {
            item.mat.emissive.setHex(0xef4444);
            item.mat.emissiveIntensity = 1.2 + 0.5 * Math.sin(elapsed * 14);
          }
        }
      }

      // L. Direct DOM Telemetry Strip Mutation (Zero React setState churn!)
      if (domStatusTimer >= 0.35 && liveTelemetryRef.current) {
        domStatusTimer = 0;
        const cutTag = sim.cncCuttingActive ? 'CUTTING' : sim.robotPhase.toUpperCase();
        liveTelemetryRef.current.textContent = `KR-60 ${cutTag} · QA ${412 + sim.passedCount} OK / ${4 + sim.rejectedCount} REJ · A* ${sim.obstacles.size} OBS`;
      }
    });

    return () => {
      lightingHandlerRef.current = null;
      zoomHandlerRef.current = null;
      stageHandlesRef.current = null;
      inspectorRef.current?.dispose();
      inspectorRef.current = null;
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('contextmenu', onContextMenu);
      renderer.domElement.removeEventListener('wheel', onWheel);
      for (const g of dynamicPathGeos) g.dispose();
      floorTex.dispose();
      runtime.dispose();
    };
  }, [focusCameraOnMachine, stopGuidedTourQuietly, syncHudDiscrete]);

  const activeTourStop = getGuidedTourStopByIndex(tourStopIndex);

  if (webglFailed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[#131519] p-6 text-center">
        <p className="font-mono-tech text-xs uppercase tracking-wider text-[#c2c9d6]">
          CAD 2D Fallback Active · WebGL Context Unavailable
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#131519]">
      {/* Primary Interactive Three.js WebGL2 Stage (100% Unobstructed Hero Canvas) */}
      <div
        ref={containerRef}
        data-testid="factory-3d-stage"
        className="h-full w-full select-none touch-none"
        aria-label="AeroForge 3D Smart Factory Interactive Viewport"
      />

      {/* COMPACT TOP-LEFT INTERACTIVE FLOOR MODE TOOLBAR (ZERO!) */}
      <div
        data-testid="interactive-floor-toolbar"
        className="pointer-events-none absolute left-2.5 right-2.5 top-2 z-20 flex flex-wrap items-center justify-between gap-1.5"
      >
        <div
          className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-[5px] border border-white/15 bg-[#14171d]/92 p-1 shadow-[0_4px_14px_rgba(0,0,0,0.45)]"
          role="group"
          aria-label="3D Factory Floor Interactive Modes"
        >
          <button
            type="button"
            data-testid="floor-mode-inspect"
            aria-pressed={floorMode === 'inspect'}
            onClick={() => handleModeSwitch('inspect')}
            className={`rounded-[3px] px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer ${
              floorMode === 'inspect'
                ? 'bg-[#f59e0b] text-[#111317]'
                : 'text-[#d1d5db] hover:bg-white/10 hover:text-white'
            }`}
          >
            {lang === 'vi' ? 'Soi Máy 3D' : 'Inspect'}
          </button>

          <button
            type="button"
            data-testid="floor-mode-obstacle"
            aria-pressed={floorMode === 'obstacle'}
            onClick={() => handleModeSwitch('obstacle')}
            className={`rounded-[3px] px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer ${
              floorMode === 'obstacle'
                ? 'bg-[#f59e0b] text-[#111317]'
                : 'text-[#d1d5db] hover:bg-white/10 hover:text-white'
            }`}
          >
            {lang === 'vi' ? 'Vật Cản A*' : 'AGV A*'}
          </button>

          <button
            type="button"
            data-testid="floor-mode-command-ik"
            aria-pressed={floorMode === 'command-ik'}
            onClick={() => handleModeSwitch('command-ik')}
            className={`rounded-[3px] px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer ${
              floorMode === 'command-ik'
                ? 'bg-[#10b981] text-[#051a12]'
                : 'text-[#d1d5db] hover:bg-white/10 hover:text-white'
            }`}
          >
            {lang === 'vi' ? 'Lệnh IK' : 'Cmd IK'}
          </button>

          <span className="mx-0.5 hidden h-3.5 w-px bg-white/15 sm:inline-block" aria-hidden="true" />

          <button
            type="button"
            data-testid="stage-cutaway-toggle-btn"
            aria-pressed={cutawayActive || thermalMode}
            onClick={onToggleCutaway}
            className={`rounded-[3px] px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer ${
              cutawayActive || thermalMode
                ? 'bg-[#38bdf8] text-[#061320]'
                : 'text-[#d1d5db] hover:bg-white/10 hover:text-white'
            }`}
          >
            {lang === 'vi' ? 'Mặt Cắt CNC' : 'CNC Cutaway'}
          </button>

          <button
            type="button"
            data-testid="stage-vision-pip-toggle"
            aria-pressed={visionPipOpen}
            onClick={() => {
              setVisionPipOpen((v) => !v);
              syncHudDiscrete();
            }}
            className={`rounded-[3px] px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer ${
              visionPipOpen
                ? 'bg-[#10b981] text-[#051a12]'
                : 'text-[#d1d5db] hover:bg-white/10 hover:text-white'
            }`}
          >
            {lang === 'vi' ? 'Cam QA' : 'Vision QA'}
          </button>

          <button
            type="button"
            data-testid="stage-inject-defect-btn"
            onClick={handleInjectDefect}
            className="rounded-[3px] border border-[#ef4444]/65 bg-[#ef4444]/18 px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase text-[#fca5a5] transition-colors hover:bg-[#dc2626] hover:text-white cursor-pointer"
          >
            {lang === 'vi' ? '+ Phôi Lỗi' : '+ Defect'}
          </button>
        </div>

        {/* Right Compact FPS + Mode Controls */}
        <div className="pointer-events-auto flex items-center gap-1.5">
          {floorMode === 'obstacle' && (
            <div className="flex items-center gap-1 rounded-[5px] border border-[#f59e0b]/60 bg-[#14171d]/94 p-1 font-mono-tech text-[9.5px]">
              <button
                type="button"
                data-testid="drop-maze-preset-btn"
                onClick={handleDropMazePreset}
                className="rounded-[3px] bg-[#f59e0b] px-2 py-0.5 font-bold uppercase text-[#111317] hover:bg-[#fbbf24] cursor-pointer"
              >
                {lang === 'vi' ? 'Mê Cung A*' : 'Drop Maze'}
              </button>
              <button
                type="button"
                data-testid="clear-obstacles-btn"
                onClick={handleClearObstacles}
                className="rounded-[3px] border border-white/20 px-2 py-0.5 font-bold uppercase text-[#e5e7eb] hover:border-white/50 cursor-pointer"
              >
                {lang === 'vi' ? 'Xóa' : 'Clear'}
              </button>
            </div>
          )}

          {floorMode === 'command-ik' && (
            <button
              type="button"
              data-testid="resume-auto-cycle-btn"
              onClick={handleResumeAutoCycle}
              className="rounded-[4px] border border-[#10b981]/70 bg-[#10b981] px-2.5 py-1 font-mono-tech text-[9.5px] font-bold uppercase text-[#04150e] hover:bg-[#34d399] cursor-pointer"
            >
              {lang === 'vi' ? 'Chạy Tự Động' : 'Resume Auto'}
            </button>
          )}

          <button
            type="button"
            data-testid="stage-tour-toggle-btn"
            aria-pressed={tourActive}
            onClick={handleToggleTour}
            title={
              lang === 'vi'
                ? 'Tham quan camera điện ảnh 4 điểm nhấn phân xưởng'
                : 'Guided cinematic camera tour across 4 factory landmarks'
            }
            className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer whitespace-nowrap ${
              tourActive
                ? 'border-[#f59e0b] bg-[#f59e0b] text-[#111317]'
                : 'border-white/15 bg-[#14171d]/92 text-[#d1d5db] hover:border-[#f59e0b]/70 hover:text-white'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-3 w-3 shrink-0"
              aria-hidden="true"
            >
              <circle cx="5" cy="18" r="2.5" />
              <circle cx="19" cy="6" r="2.5" />
              <path d="M7.2 16.5C11 14 13 10 16.8 7.5" strokeLinecap="round" />
            </svg>
            <span>
              {tourActive
                ? `${lang === 'vi' ? 'Tour' : 'Tour'} ${activeTourStop.code}`
                : lang === 'vi'
                  ? 'Tham Quan'
                  : 'Tour'}
            </span>
          </button>

          <button
            type="button"
            data-testid="stage-sound-toggle-btn"
            aria-pressed={soundEnabled}
            onClick={handleToggleSound}
            title={
              lang === 'vi'
                ? 'Bật/Tắt âm thanh xưởng Web Audio (mặc định tắt)'
                : 'Toggle procedural Web Audio smart factory foley (muted by default)'
            }
            className={`inline-flex items-center gap-1 rounded-[4px] border px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer whitespace-nowrap ${
              soundEnabled
                ? 'border-[#10b981] bg-[#10b981] text-[#04150e]'
                : 'border-white/15 bg-[#14171d]/92 text-[#d1d5db] hover:border-[#10b981]/70 hover:text-white'
            }`}
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              className="h-3 w-3 shrink-0"
              aria-hidden="true"
            >
              <path d="M11 5 6 9H3v6h3l5 4V5Z" strokeLinejoin="round" />
              {soundEnabled ? (
                <path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" strokeLinecap="round" />
              ) : (
                <path d="m16 9 5 6m0-6-5 6" strokeLinecap="round" />
              )}
            </svg>
            <span>
              {lang === 'vi'
                ? soundEnabled
                  ? 'Âm: BẬT'
                  : 'Âm: TẮT'
                : soundEnabled
                  ? 'Sound: ON'
                  : 'Sound: OFF'}
            </span>
          </button>

          <div
            className="inline-flex items-center rounded-[4px] border border-white/15 bg-[#14171d]/92 font-mono-tech text-[10px] font-bold text-[#e5e7eb]"
            role="group"
            aria-label="3D Camera Zoom Controls"
          >
            <button
              type="button"
              data-testid="stage-zoom-in"
              onClick={() => zoomHandlerRef.current?.(-1.2)}
              title="Zoom In (Ctrl + Scroll)"
              aria-label="Zoom In"
              className="px-2 py-0.5 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              +
            </button>
            <span className="h-3 w-px bg-white/15" aria-hidden="true" />
            <button
              type="button"
              data-testid="stage-zoom-out"
              onClick={() => zoomHandlerRef.current?.(1.2)}
              title="Zoom Out (Ctrl + Scroll)"
              aria-label="Zoom Out"
              className="px-2 py-0.5 hover:bg-white/10 hover:text-white cursor-pointer"
            >
              -
            </button>
          </div>

          <button
            type="button"
            data-testid="stage-shader-inspector-btn"
            aria-pressed={inspectorOpen}
            onClick={handleToggleShaderInspector}
            className={`hidden rounded-[4px] border px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors xl:inline-flex cursor-pointer ${
              inspectorOpen
                ? 'border-[#38bdf8] bg-[#38bdf8] text-[#061320]'
                : 'border-white/15 bg-[#14171d]/92 text-[#d1d5db] hover:border-[#38bdf8]/70 hover:text-white'
            }`}
          >
            {lang === 'vi' ? 'Shader' : 'Shader'}
          </button>

          <div
            data-testid="stage-fps-pill"
            className="hidden items-center gap-1.5 rounded-[4px] border border-white/15 bg-[#14171d]/92 px-2 py-1 font-mono-tech text-[9.5px] font-bold text-[#e5e7eb] md:inline-flex"
          >
            <span className="h-1.5 w-1.5 rounded-full bg-[#10b981]" />
            <span ref={fpsBadgeTextRef}>60 FPS · 1.4ms | GPU</span>
          </div>
        </div>
      </div>

      {/* WAVE 19C GUIDED CINEMATIC TOUR CAPTION STRIP (VISIBLE ONLY WHILE TOUR IS ACTIVE) */}
      {tourActive && (
        <div
          data-testid="guided-tour-caption"
          className="pointer-events-auto absolute right-2.5 top-12 z-20 flex max-w-[calc(100%-20px)] flex-wrap items-center gap-2 rounded-[5px] border border-[#f59e0b]/65 bg-[#14171d]/95 px-2.5 py-1.5 font-mono-tech text-[9.5px] text-[#f4f6f9] shadow-[0_6px_18px_rgba(0,0,0,0.5)]"
        >
          <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-[#f59e0b]" aria-hidden="true" />
          <span className="font-bold uppercase text-[#fbbf24]">
            {lang === 'vi' ? 'TOUR' : 'TOUR'} {activeTourStop.code}
          </span>
          <span className="font-semibold text-[#f4f6f9]">
            {lang === 'vi' ? activeTourStop.labelVi : activeTourStop.labelEn}
          </span>
          <div className="ml-1 flex items-center gap-1" role="group" aria-label="Tour stops">
            {GUIDED_TOUR_STOPS.map((stop, idx) => {
              const current = idx === tourStopIndex;
              return (
                <button
                  key={stop.id}
                  type="button"
                  data-testid={`tour-stop-${stop.id}`}
                  aria-pressed={current}
                  title={lang === 'vi' ? stop.labelVi : stop.labelEn}
                  onClick={() => handleJumpTourStop(stop.id)}
                  className={`h-4 min-w-4 rounded-[2px] border px-1 text-[8.5px] font-bold transition-colors cursor-pointer ${
                    current
                      ? 'border-[#f59e0b] bg-[#f59e0b] text-[#111317]'
                      : 'border-white/20 bg-white/5 text-[#c2c9d6] hover:border-[#f59e0b]/70 hover:text-white'
                  }`}
                >
                  {stop.stepNumber}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* ON-DEMAND AI OPTICAL VISION INSPECTOR PIP (CLOSED BY DEFAULT ON HERO!) */}
      <VisionInspectorPip
        open={visionPipOpen}
        frame={hud.visionFrame}
        lang={lang}
        passedCount={hud.passedCount}
        rejectedCount={hud.rejectedCount}
        onInjectDefect={handleInjectDefect}
        onClose={() => setVisionPipOpen(false)}
      />

      {/* FLOATING MACHINE TELEMETRY OVERLAY (When a 3D Machine is Clicked) */}
      {selectedMachine && (
        <MachineTelemetryOverlay
          machineId={selectedMachine}
          lang={lang}
          telemetry={telemetry}
          activeFaults={activeFaults}
          thermalMode={thermalMode}
          cncSpindleRpm={hud.cncSpindleRpm}
          cncCuttingActive={hud.cncCuttingActive}
          robotPhase={hud.robotPhase}
          agvs={hud.agvs}
          obstacleCount={hud.obstacleCount}
          scrapBinCount={hud.scrapBinCount}
          onClose={() => setSelectedMachine(null)}
          onInjectBearingOverheat={handleInjectBearingOverheat}
          onExecuteAiRecovery={handleExecuteAiRecovery}
          onInjectDefectivePart={handleInjectDefect}
          onToggleThermal={onToggleThermal}
          onDropMazePreset={handleDropMazePreset}
          onResetOverview={handleResetOverview}
        />
      )}

      {/* DYNAMIC 3D-PROJECTED HOVER CALLOUT PIN (Zero React setState, driven by HoverCalloutManager!) */}
      <div
        ref={hoverPinElRef}
        className="pointer-events-none absolute left-0 top-0 z-20 w-[196px] rounded-[4px] border border-[#f59e0b]/75 bg-[#14171d]/95 px-2.5 py-1.5 font-mono-tech shadow-[0_6px_18px_rgba(0,0,0,0.5)] transition-opacity duration-100"
        style={{ opacity: 0, transform: 'translate3d(-999px,-999px,0)' }}
      >
        <span ref={hoverPinTitleRef} className="block text-[10px] font-bold text-[#f4f6f9]" />
        <span ref={hoverPinSubRef} className="block text-[8.5px] font-semibold text-[#fbbf24]" />
      </div>

      {/* FLIR IRONBOW THERMAL CALIBRATION BAR (Visible in Thermal IR mode) */}
      {thermalMode && (
        <div
          data-testid="thermal-legend-bar"
          className="pointer-events-none absolute bottom-9 left-2.5 z-20 rounded-[4px] border border-[#f59e0b]/70 bg-[#14171d]/94 px-3 py-1.5 font-mono-tech text-[#f4f6f9]"
        >
          <div className="mb-1 flex items-center justify-between gap-4 text-[9px] font-bold uppercase text-[#fbbf24]">
            <span>FLIR IRONBOW + CNC X-RAY</span>
            <span>MAX {Math.max(telemetry.spindleTempC, 118).toFixed(0)}°C</span>
          </div>
          <div className="ironbow-gradient h-2 w-44 rounded-[2px]" />
          <div className="mt-0.5 flex justify-between text-[8.5px] text-[#c2c9d6]">
            <span>25°C</span>
            <span>62°C</span>
            <span>95°C</span>
            <span>130°C</span>
          </div>
        </div>
      )}

      {/* COMPACT BOTTOM-LEFT DIRECT-DOM STATUS PILL */}
      <div className="pointer-events-none absolute bottom-2 left-2.5 z-10 hidden rounded-[3px] border border-white/12 bg-[#14171d]/90 px-2 py-0.5 font-mono-tech text-[9px] font-semibold text-[#d1d5db] xl:inline-block">
        <span ref={liveTelemetryRef}>KR-60 ACTIVE · QA 412 OK / 4 REJ · A* 0 OBS</span>
      </div>

      {/* WAVE 18 INTERACTIVE ACTIVITY CHOREOGRAPHY DIRECTOR BAR (ZERO EMOJIS, BILINGUAL VI/EN) */}
      <div
        data-testid="living-activity-bar"
        className="pointer-events-auto absolute bottom-2 left-2 right-2 z-20 flex flex-wrap items-center justify-center gap-1 rounded-[5px] border border-white/15 bg-[#14171d]/94 p-1 shadow-[0_6px_18px_rgba(0,0,0,0.52)] sm:left-auto sm:right-2.5 sm:justify-end"
        role="group"
        aria-label={lang === 'vi' ? 'Điều Phối Hoạt Động Xưởng 3D' : '3D Bay Activity Choreography'}
      >
        <span
          className="hidden items-center gap-1.5 px-1.5 font-mono-tech text-[8.5px] font-bold uppercase tracking-wider text-[#939cad] md:inline-flex"
          title={
            lang === 'vi'
              ? getLivingActivityPhaseSpec(activityPhase).actorCueVi
              : getLivingActivityPhaseSpec(activityPhase).actorCueEn
          }
        >
          <span
            className="h-1.5 w-1.5 rounded-full"
            style={{ backgroundColor: getLivingActivityPhaseSpec(activityPhase).accentHex }}
            aria-hidden="true"
          />
          {lang === 'vi' ? 'KỊCH BẢN' : 'CREW'}
        </span>

        {LIVING_ACTIVITY_PHASES.map((phase) => {
          const active = activityPhase === phase.id;
          const activeClass =
            phase.id === 'pre-check'
              ? 'bg-[#38bdf8] text-[#061320]'
              : phase.id === 'machining'
                ? 'bg-[#f59e0b] text-[#111317]'
                : phase.id === 'laser-qc'
                  ? 'bg-[#22d3ee] text-[#051820]'
                  : 'bg-[#10b981] text-[#04150e]';
          return (
            <button
              key={phase.id}
              type="button"
              data-testid={`activity-phase-${phase.id}`}
              aria-pressed={active}
              title={lang === 'vi' ? phase.actorCueVi : phase.actorCueEn}
              onClick={() => handleSelectActivityPhase(phase.id)}
              className={`rounded-[3px] px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? activeClass
                  : 'text-[#d1d5db] hover:bg-white/10 hover:text-white'
              }`}
            >
              <span className="mr-1 opacity-75">{phase.code}</span>
              {lang === 'vi' ? phase.labelVi : phase.labelEn}
            </button>
          );
        })}

        <span className="mx-0.5 hidden h-3.5 w-px bg-white/15 sm:inline-block" aria-hidden="true" />

        <button
          type="button"
          data-testid="activity-auto-toggle"
          aria-pressed={activityAutoCycle}
          onClick={handleToggleActivityAutoCycle}
          className={`inline-flex items-center gap-1 rounded-[3px] border px-2 py-1 font-mono-tech text-[9px] font-bold uppercase transition-colors cursor-pointer whitespace-nowrap ${
            activityAutoCycle
              ? 'border-[#10b981] bg-[#10b981]/20 text-[#34d399]'
              : 'border-white/15 bg-white/5 text-[#c2c9d6] hover:border-white/35 hover:text-white'
          }`}
        >
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              activityAutoCycle ? 'bg-[#34d399]' : 'bg-[#6b7280]'
            }`}
            aria-hidden="true"
          />
          {lang === 'vi' ? 'Tự Động' : 'Auto'}
        </button>
      </div>

      {/* LIVE A* STATS BAR WHEN OBSTACLES ACTIVE */}
      {(floorMode === 'obstacle' || hud.obstacleCount > 0) && (
        <div
          data-testid="astar-stats-badge"
          className="pointer-events-none absolute bottom-12 right-2.5 z-20 rounded-[4px] border border-[#38bdf8]/60 bg-[#14171d]/94 px-2.5 py-0.5 font-mono-tech text-[9px] font-bold text-[#e5e7eb] whitespace-nowrap"
        >
          <span className="text-[#fbbf24]">OBS: {hud.obstacleCount}</span>
          <span className="mx-1.5 text-white/30">|</span>
          <span className="text-[#38bdf8]">NODES: {hud.lastNodesExplored}</span>
          <span className="mx-1.5 text-white/30">|</span>
          <span className="text-[#34d399]">{hud.lastReplanMs.toFixed(2)}ms</span>
        </div>
      )}

      {/* COMMAND IK TARGET STATUS PILL */}
      {floorMode === 'command-ik' && hud.commandIkTarget && (
        <div
          data-testid="ik-command-status-pill"
          className={`pointer-events-none absolute bottom-12 right-2.5 z-20 rounded-[4px] border px-2.5 py-0.5 font-mono-tech text-[9px] font-bold whitespace-nowrap ${
            hud.commandIkTarget.reachable
              ? 'border-[#10b981]/75 bg-[#0a1d17]/95 text-[#6ee7b7]'
              : 'border-[#f59e0b]/85 bg-[#221608]/95 text-[#fde68a]'
          }`}
        >
          {hud.commandIkTarget.reachable
            ? `IK [${Math.round(hud.commandIkTarget.targetMm.x)}, ${Math.round(hud.commandIkTarget.targetMm.y)}, ${Math.round(hud.commandIkTarget.targetMm.z)}] mm`
            : `CLAMPED > ${hud.commandIkTarget.maxReachMm} mm`}
        </div>
      )}
    </div>
  );
}

export default FactoryTwinStage3D;
