import { useCallback, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import {
  clampFrameDelta,
  createFpsTelemetrySampler,
  frameDamping,
  shouldRunRafLoop,
  subscribeReducedMotion,
  type FpsTelemetrySample,
} from '../utils/studioMotion';
import { CAMERA_PRESETS } from '../data/factoryCatalog';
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
import { temperatureToIronbowHex } from '../engines/factoryTwin';
import { ROBOT_GEOMETRY_MM } from '../engines/kinematics';
import type {
  ActiveFaults,
  CameraPresetId,
  FaultId,
  JointAnglesDeg,
  Lang,
  OeeTelemetry,
  RobotControlMode,
  ThemeMode,
} from '../types/factory';
import {
  createFactoryFloorTexture,
  createGantryBannerTexture,
  createHazardCrateTexture,
  createIndustrialBayEnvironment,
  createSmokeParticleTexture,
} from './factoryEnvironment';
import { MachineTelemetryOverlay } from './MachineTelemetryOverlay';
import { VisionInspectorPip } from './VisionInspectorPip';

interface FactoryTwinStage3DProps {
  cameraPreset: CameraPresetId;
  thermalMode: boolean;
  theme: ThemeMode;
  lang: Lang;
  robotMode: RobotControlMode;
  jointAngles: JointAnglesDeg;
  isWelding: boolean;
  activeFaults: ActiveFaults;
  telemetry: OeeTelemetry;
  simPaused?: boolean;
  resetSignal?: number;
  onQaInspect: (passed: boolean) => void;
  onSetFault: (faultId: FaultId, active: boolean) => void;
  onClearFaults: () => void;
  onToggleThermal: () => void;
  onSelectCameraPreset: (preset: CameraPresetId) => void;
  onLiveRobotSync?: (payload: {
    angles: JointAnglesDeg;
    robotPhase: RobotLivePhase;
    cncCuttingActive: boolean;
  }) => void;
  onFpsTelemetry?: (sample: FpsTelemetrySample) => void;
}

interface ThermalTrackedMat {
  mat: THREE.MeshStandardMaterial;
  baseColor: THREE.Color;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
  baseMetalness: number;
  baseRoughness: number;
  zone:
    | 'cold'
    | 'warm-servo'
    | 'bearing-joint'
    | 'spindle-core'
    | 'weld-tip'
    | 'conveyor'
    | 'agv';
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
  { pos: [number, number, number]; look: [number, number, number]; radius: number; labelEn: string; labelVi: string }
> = {
  'kr60-robot': {
    pos: [2.75, 2.55, 3.15],
    look: [0.0, 1.15, 0.0],
    radius: 0.95,
    labelEn: 'KR-60 6-Axis Industrial Robot',
    labelVi: 'Robot Công Nghiệp 6 Trục KR-60',
  },
  'cnc-mill': {
    pos: [2.5, 3.35, 5.2],
    look: [0.1, 1.05, 0.15],
    radius: 1.35,
    labelEn: '5-Axis CNC Machining Center #2',
    labelVi: 'Trung Tâm CNC 5 Trục #2',
  },
  'vision-gate': {
    pos: [4.6, 2.25, 4.15],
    look: [2.65, 1.05, 1.15],
    radius: 1.05,
    labelEn: 'AI Optical Vision Gate & Pusher',
    labelVi: 'Cổng Thị Giác AI & Piston Loại Phôi',
  },
  'agv-01': {
    pos: [2.2, 3.45, 7.6],
    look: [0.2, 0.45, 3.8],
    radius: 0.78,
    labelEn: 'Autonomous Forklift AGV-01',
    labelVi: 'Xe Nâng Tự Hành AGV-01',
  },
  'agv-02': {
    pos: [-2.2, 3.45, 7.6],
    look: [-0.2, 0.45, 4.2],
    radius: 0.78,
    labelEn: 'Autonomous Forklift AGV-02',
    labelVi: 'Xe Nâng Tự Hành AGV-02',
  },
};

function createWorkpieceMeshPair(
  rawMat: THREE.MeshStandardMaterial,
  machinedMat: THREE.MeshStandardMaterial,
  pocketMat: THREE.MeshStandardMaterial,
  crackMat: THREE.MeshBasicMaterial,
) {
  const root = new THREE.Group();

  // State A: Raw extruded aluminum billet block
  const rawGroup = new THREE.Group();
  const rawBlock = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.24), rawMat);
  rawBlock.position.y = 0.055;
  rawBlock.castShadow = true;
  rawGroup.add(rawBlock);

  const rawChamfer = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.025, 0.2), rawMat);
  rawChamfer.position.y = 0.118;
  rawGroup.add(rawChamfer);
  root.add(rawGroup);

  // State B: Gleaming precision-milled aerospace turbine bracket
  const machinedGroup = new THREE.Group();
  const baseFlange = new THREE.Mesh(new THREE.BoxGeometry(0.33, 0.052, 0.25), machinedMat);
  baseFlange.position.y = 0.026;
  baseFlange.castShadow = true;
  machinedGroup.add(baseFlange);

  // Sculpted side stiffening ribs
  const ribL = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.23), machinedMat);
  ribL.position.set(-0.125, 0.068, 0);
  ribL.castShadow = true;
  machinedGroup.add(ribL);

  const ribR = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.085, 0.23), machinedMat);
  ribR.position.set(0.125, 0.068, 0);
  ribR.castShadow = true;
  machinedGroup.add(ribR);

  // Dark machined weight-relief pockets
  const pocketL = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.02, 0.15), pocketMat);
  pocketL.position.set(-0.065, 0.054, 0);
  machinedGroup.add(pocketL);

  const pocketR = new THREE.Mesh(new THREE.BoxGeometry(0.075, 0.02, 0.15), pocketMat);
  pocketR.position.set(0.065, 0.054, 0);
  machinedGroup.add(pocketR);

  // Precision milled central turbine collar boss
  const hubBoss = new THREE.Mesh(new THREE.CylinderGeometry(0.052, 0.06, 0.095, 16), machinedMat);
  hubBoss.position.set(0, 0.068, 0);
  hubBoss.castShadow = true;
  machinedGroup.add(hubBoss);

  const hubBore = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.1, 14), pocketMat);
  hubBore.position.set(0, 0.07, 0);
  machinedGroup.add(hubBore);

  // Micro-crack visual defect indicator (visible only on defective parts!)
  const crackMarker = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.022, 0.03), crackMat);
  crackMarker.position.set(0.05, 0.115, 0.04);
  crackMarker.rotation.y = 0.45;
  crackMarker.visible = false;
  machinedGroup.add(crackMarker);

  machinedGroup.visible = false;
  root.add(machinedGroup);

  return { root, rawGroup, machinedGroup, crackMarker };
}

function buildSafetyPalletMesh(
  hazardMat: THREE.MeshStandardMaterial,
  woodMat: THREE.MeshStandardMaterial,
  steelMat: THREE.MeshStandardMaterial,
): THREE.Group {
  const grp = new THREE.Group();

  // Industrial wooden pallet base skids
  const palletDeck = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.045, 0.46), woodMat);
  palletDeck.position.y = 0.06;
  palletDeck.castShadow = true;
  palletDeck.receiveShadow = true;
  grp.add(palletDeck);

  for (const sz of [-0.18, 0, 0.18]) {
    const skid = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.04, 0.055), woodMat);
    skid.position.set(0, 0.02, sz);
    grp.add(skid);
  }

  // Yellow/Black OSHA hazard-striped industrial safety crate
  const crate = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.36, 0.42), hazardMat);
  crate.position.y = 0.265;
  crate.castShadow = true;
  crate.receiveShadow = true;
  grp.add(crate);

  // Dark steel reinforced corner straps & top bevel lid
  const lid = new THREE.Mesh(new THREE.BoxGeometry(0.44, 0.032, 0.44), steelMat);
  lid.position.y = 0.455;
  lid.castShadow = true;
  grp.add(lid);

  return grp;
}

export function FactoryTwinStage3D({
  cameraPreset,
  thermalMode,
  theme,
  lang,
  robotMode,
  jointAngles,
  isWelding,
  activeFaults,
  telemetry,
  simPaused = false,
  resetSignal = 0,
  onQaInspect,
  onSetFault,
  onClearFaults,
  onToggleThermal,
  onSelectCameraPreset,
  onLiveRobotSync,
  onFpsTelemetry,
}: FactoryTwinStage3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // 3-Mode Direct Interactive Floor State
  const [floorMode, setFloorMode] = useState<InteractiveFloorMode>('inspect');
  const [selectedMachine, setSelectedMachine] = useState<InspectableMachineId | null>(null);
  const [hoveredMachine, setHoveredMachine] = useState<InspectableMachineId | null>(null);

  // Pure deterministic live factory simulation ref (60fps zero-alloc updates)
  const simRef = useRef<FactorySimulationState | null>(null);
  if (!simRef.current) {
    simRef.current = createInitialFactorySimulation();
  }

  // React HUD snapshot updated smoothly at ~8 Hz or immediately on user click actions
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

  const syncHudNow = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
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
  }, []);

  // Reactive refs read inside requestAnimationFrame without recreating WebGL context
  const stateRef = useRef({
    thermalMode,
    theme,
    lang,
    robotMode,
    jointAngles,
    isWelding,
    activeFaults,
    telemetry,
    floorMode,
    selectedMachine,
    simPaused,
    onQaInspect,
    onLiveRobotSync,
    onFpsTelemetry,
  });

  stateRef.current = {
    thermalMode,
    theme,
    lang,
    robotMode,
    jointAngles,
    isWelding,
    activeFaults,
    telemetry,
    floorMode,
    selectedMachine,
    simPaused,
    onQaInspect,
    onLiveRobotSync,
    onFpsTelemetry,
  };

  const reducedMotionRef = useRef(false);
  useEffect(() => {
    return subscribeReducedMotion((reduced) => {
      reducedMotionRef.current = reduced;
    });
  }, []);

  // Dirty flags for instant 3D obstacle & A* path tube regeneration
  const obstaclesDirtyRef = useRef(true);
  const pathsDirtyRef = useRef(true);

  // Camera target & spherical orbit refs
  const camControlRef = useRef({
    targetPos: new THREE.Vector3(4.4, 5.9, 11.2),
    targetLook: new THREE.Vector3(0.1, 1.05, 1.15),
    currentLook: new THREE.Vector3(0.1, 1.05, 1.15),
    isUserOrbiting: false,
    spherical: new THREE.Spherical(),
  });

  useEffect(() => {
    const spec = CAMERA_PRESETS.find((c) => c.id === cameraPreset) ?? CAMERA_PRESETS[0];
    camControlRef.current.targetPos.set(spec.position[0], spec.position[1], spec.position[2]);
    camControlRef.current.targetLook.set(spec.target[0], spec.target[1], spec.target[2]);
    camControlRef.current.isUserOrbiting = false;
  }, [cameraPreset, resetSignal]);

  // Smooth camera glide when clicking a machine in 3D or switching floor modes
  const focusCameraOnMachine = useCallback((id: InspectableMachineId) => {
    const view = MACHINE_FOCUS_VIEWS[id];
    camControlRef.current.targetPos.set(view.pos[0], view.pos[1], view.pos[2]);
    camControlRef.current.targetLook.set(view.look[0], view.look[1], view.look[2]);
    camControlRef.current.isUserOrbiting = false;
  }, []);

  const handleModeSwitch = useCallback((nextMode: InteractiveFloorMode) => {
    setFloorMode(nextMode);
    if (nextMode === 'obstacle') {
      setSelectedMachine(null);
      // High wide view so ALL 17 maze obstacles + FULL Cyan & Lime S-curve A* highways are visible!
      camControlRef.current.targetPos.set(0.1, 9.0, 10.6);
      camControlRef.current.targetLook.set(0.0, 0.2, 3.8);
      camControlRef.current.isUserOrbiting = false;
    } else if (nextMode === 'command-ik') {
      setSelectedMachine(null);
      camControlRef.current.targetPos.set(3.2, 3.7, 5.1);
      camControlRef.current.targetLook.set(0.0, 0.92, 0.12);
      camControlRef.current.isUserOrbiting = false;
    } else {
      const spec = CAMERA_PRESETS.find((c) => c.id === 'overview') ?? CAMERA_PRESETS[0];
      camControlRef.current.targetPos.set(spec.position[0], spec.position[1], spec.position[2]);
      camControlRef.current.targetLook.set(spec.target[0], spec.target[1], spec.target[2]);
      camControlRef.current.isUserOrbiting = false;
    }
  }, []);

  const handleInjectDefect = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
    injectDefectivePart(s);
    syncHudNow();
  }, [syncHudNow]);

  const handleDropMazePreset = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
    applyMazePreset(s);
    obstaclesDirtyRef.current = true;
    pathsDirtyRef.current = true;
    syncHudNow();
  }, [syncHudNow]);

  const handleClearObstacles = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
    clearFloorObstacles(s);
    obstaclesDirtyRef.current = true;
    pathsDirtyRef.current = true;
    syncHudNow();
  }, [syncHudNow]);

  const handleResumeAutoCycle = useCallback(() => {
    const s = simRef.current;
    if (!s) return;
    resumeAutoCycle(s);
    syncHudNow();
  }, [syncHudNow]);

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

  // Floor texture & scene background regeneration on theme/thermal switch
  const floorMatRef = useRef<THREE.MeshStandardMaterial | null>(null);
  const sceneRef = useRef<THREE.Scene | null>(null);
  const floorTexRef = useRef<THREE.CanvasTexture | null>(null);

  useEffect(() => {
    if (!floorMatRef.current || !sceneRef.current) return;
    const isLight = theme === 'light';
    const nextTex = createFactoryFloorTexture(isLight, thermalMode);
    if (floorTexRef.current) {
      floorTexRef.current.dispose();
    }
    floorTexRef.current = nextTex;
    floorMatRef.current.map = nextTex;
    floorMatRef.current.roughness = thermalMode ? 0.88 : isLight ? 0.42 : 0.4;
    floorMatRef.current.metalness = thermalMode ? 0.05 : isLight ? 0.24 : 0.26;
    floorMatRef.current.needsUpdate = true;

    const bgHex = thermalMode ? 0x050312 : isLight ? 0x0a1526 : 0x060a11;
    sceneRef.current.background = new THREE.Color(bgHex);
    sceneRef.current.fog = new THREE.FogExp2(bgHex, thermalMode ? 0.02 : 0.014);
  }, [theme, thermalMode]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        powerPreference: 'high-performance',
        alpha: false,
        preserveDrawingBuffer: true,
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 960, container.clientHeight || 560);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.32;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const initLight = stateRef.current.theme === 'light';
    const initBg = stateRef.current.thermalMode
      ? 0x050312
      : initLight
        ? 0x0a1526
        : 0x060a11;
    scene.background = new THREE.Color(initBg);
    scene.fog = new THREE.FogExp2(initBg, 0.014);

    const envMap = createIndustrialBayEnvironment(renderer);
    scene.environment = envMap;

    const camera = new THREE.PerspectiveCamera(
      40,
      (container.clientWidth || 960) / (container.clientHeight || 560),
      0.1,
      90,
    );
    camera.position.copy(camControlRef.current.targetPos);
    camera.lookAt(camControlRef.current.targetLook);

    // =========================================================================
    // 1. OMNIVERSE HIGH-BAY STUDIO LIGHTING RIG
    // =========================================================================
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.3);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.35);
    keyLight.position.set(6.5, 12.5, 7.8);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 30;
    const d = 9.0;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimCyanLight = new THREE.DirectionalLight(0x38bdf8, 1.25);
    rimCyanLight.position.set(-8.5, 6.5, -5.5);
    scene.add(rimCyanLight);

    const heroCellSpot = new THREE.PointLight(0xfff1d6, 2.8, 11.0, 1.3);
    heroCellSpot.position.set(0.8, 3.8, 1.2);
    scene.add(heroCellSpot);

    // Flickering warm orange-gold CNC cutting spark arc-flash light!
    const cncSparkLight = new THREE.PointLight(0xff9b26, 0, 5.8, 1.4);
    cncSparkLight.position.set(
      FACTORY_LAYOUT.cncChuckPos.x + 0.12,
      FACTORY_LAYOUT.cncChuckPos.y + 0.22,
      FACTORY_LAYOUT.cncChuckPos.z + 0.14,
    );
    scene.add(cncSparkLight);

    // =========================================================================
    // 2. INDUSTRIAL PBR MATERIAL REGISTRY + FLIR THERMAL TRACKER
    // =========================================================================
    const trackedMaterials: ThermalTrackedMat[] = [];
    const registerMat = (
      params: THREE.MeshStandardMaterialParameters,
      zone: ThermalTrackedMat['zone'],
    ): THREE.MeshStandardMaterial => {
      const mat = new THREE.MeshStandardMaterial(params);
      trackedMaterials.push({
        mat,
        baseColor: mat.color.clone(),
        baseEmissive: mat.emissive.clone(),
        baseEmissiveIntensity: mat.emissiveIntensity,
        baseMetalness: mat.metalness,
        baseRoughness: mat.roughness,
        zone,
      });
      return mat;
    };

    const darkSteelMat = registerMat(
      { color: 0x243144, metalness: 0.72, roughness: 0.32 },
      'cold',
    );
    const gunmetalMat = registerMat(
      { color: 0x3b4c66, metalness: 0.76, roughness: 0.26 },
      'cold',
    );
    const cncCabinetMat = registerMat(
      { color: 0x2e3d54, metalness: 0.68, roughness: 0.28 },
      'cold',
    );
    const brushedAlumMat = registerMat(
      { color: 0xc8d7ea, metalness: 0.85, roughness: 0.2 },
      'conveyor',
    );
    const safetyAmberMat = registerMat(
      {
        color: 0xff8c00,
        emissive: 0x381600,
        emissiveIntensity: 0.26,
        metalness: 0.34,
        roughness: 0.24,
      },
      'warm-servo',
    );
    const robotServoMat = registerMat(
      { color: 0x1b2537, metalness: 0.66, roughness: 0.28 },
      'warm-servo',
    );
    const cableHoseMat = registerMat(
      { color: 0x111827, metalness: 0.2, roughness: 0.68 },
      'cold',
    );
    const bearingCollarMat = registerMat(
      {
        color: 0x38bdf8,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.78,
        metalness: 0.45,
        roughness: 0.2,
      },
      'bearing-joint',
    );
    const spindleCoreMat = registerMat(
      {
        color: 0x94a3b8,
        emissive: 0x082f49,
        emissiveIntensity: 0.35,
        metalness: 0.86,
        roughness: 0.18,
      },
      'spindle-core',
    );
    const weldTipMat = registerMat(
      {
        color: 0xf1f5f9,
        emissive: 0x38bdf8,
        emissiveIntensity: 0.55,
        metalness: 0.88,
        roughness: 0.16,
      },
      'weld-tip',
    );
    const agvBodyMat = registerMat(
      { color: 0xf59e0b, metalness: 0.38, roughness: 0.26 },
      'agv',
    );
    const agvChassisMat = registerMat(
      { color: 0x1e293b, metalness: 0.6, roughness: 0.38 },
      'agv',
    );
    const pusherRedMat = registerMat(
      { color: 0xdc2626, emissive: 0x450a0a, emissiveIntensity: 0.25, metalness: 0.42, roughness: 0.28 },
      'conveyor',
    );

    const hazardTex = createHazardCrateTexture();
    const hazardCrateMat = new THREE.MeshStandardMaterial({
      map: hazardTex,
      roughness: 0.45,
      metalness: 0.18,
    });
    const palletWoodMat = new THREE.MeshStandardMaterial({
      color: 0x8b6239,
      roughness: 0.85,
      metalness: 0.04,
    });

    // =========================================================================
    // 3. FACTORY FLOOR & OVERHEAD TRUSS + VOLUMETRIC SPOTLIGHT CONES
    // =========================================================================
    const floorTex = createFactoryFloorTexture(initLight, stateRef.current.thermalMode);
    floorTexRef.current = floorTex;
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: initLight ? 0.42 : 0.4,
      metalness: initLight ? 0.24 : 0.26,
    });
    floorMatRef.current = floorMat;
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(18, 14), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    const gantryGroup = new THREE.Group();
    const colPositions: Array<[number, number]> = [
      [-6.1, -3.9],
      [6.1, -3.9],
      [-6.1, 0.8],
    ];
    for (const [cx, cz] of colPositions) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.95, 0.28), darkSteelMat);
      col.position.set(cx, 2.475, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      gantryGroup.add(col);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.58), gunmetalMat);
      foot.position.set(cx, 0.06, cz);
      gantryGroup.add(foot);
    }

    // Rear longitudinal header truss (twin chord + diagonal lattice struts)
    const railBackTop = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.16, 0.24), darkSteelMat);
    railBackTop.position.set(0, 4.92, -3.9);
    gantryGroup.add(railBackTop);

    const railBackBot = new THREE.Mesh(new THREE.BoxGeometry(12.6, 0.14, 0.22), darkSteelMat);
    railBackBot.position.set(0, 4.46, -3.9);
    gantryGroup.add(railBackBot);

    for (let tx = -5.4; tx <= 5.4; tx += 1.2) {
      const brace = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.52, 0.06), gunmetalMat);
      brace.position.set(tx, 4.69, -3.9);
      brace.rotation.z = tx % 2.4 === 0 ? 0.42 : -0.42;
      gantryGroup.add(brace);
    }

    const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.26, 5.2), darkSteelMat);
    railLeft.position.set(-6.1, 4.82, -1.5);
    gantryGroup.add(railLeft);

    // Overhead yellow bridge crane beam
    const craneBeam = new THREE.Mesh(new THREE.BoxGeometry(12.2, 0.24, 0.28), safetyAmberMat);
    craneBeam.position.set(0, 4.56, -2.55);
    gantryGroup.add(craneBeam);

    // Overhead High-Bay LED Luminaire Fixtures + Volumetric Spotlight Cones
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const volumetricMats: THREE.MeshBasicMaterial[] = [];
    const spotPositions: Array<[number, number, number]> = [
      [-1.35, 4.5, -1.0], // CNC Machining Bay
      [0.15, 4.5, 0.25], // KR-60 Robot Cell
      [2.3, 4.5, 1.38], // AI Vision QA Gate
    ];

    for (const [sx, sy, sz] of spotPositions) {
      const housing = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.34, 0.18, 12), darkSteelMat);
      housing.position.set(sx, sy, sz);
      gantryGroup.add(housing);

      const emitter = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.26, 0.04, 12), ledMat);
      emitter.position.set(sx, sy - 0.1, sz);
      gantryGroup.add(emitter);

      // Subtle additive volumetric light cone
      const volMat = new THREE.MeshBasicMaterial({
        color: 0x7dd3fc,
        transparent: true,
        opacity: 0.042,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      volumetricMats.push(volMat);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.75, 4.1, 20, 1, true), volMat);
      cone.position.set(sx, sy - 2.18, sz);
      gantryGroup.add(cone);
    }

    // Overhead SCADA LED Banner
    const bannerTex = createGantryBannerTexture();
    const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
    const bannerBoard = new THREE.Mesh(new THREE.PlaneGeometry(5.8, 0.9), bannerMat);
    bannerBoard.position.set(0.2, 3.74, -3.72);
    gantryGroup.add(bannerBoard);

    // Safety Light-Curtain Bollards + Animated Translucent Laser Planes around Robot Cell
    const bollardPosts: Array<[number, number]> = [
      [-1.15, -0.75],
      [1.75, -0.75],
      [1.75, 0.78],
      [-1.15, 0.78],
    ];
    for (const [bx, bz] of bollardPosts) {
      const post = new THREE.Mesh(
        new THREE.CylinderGeometry(0.042, 0.052, 0.92, 12),
        safetyAmberMat,
      );
      post.position.set(bx, 0.46, bz);
      post.castShadow = true;
      gantryGroup.add(post);

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.048, 0.048, 0.08, 12),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
      );
      cap.position.set(bx, 0.96, bz);
      gantryGroup.add(cap);
    }

    const curtainPlaneMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.075,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const rightCurtain = new THREE.Mesh(new THREE.PlaneGeometry(1.52, 0.72), curtainPlaneMat);
    rightCurtain.rotation.y = Math.PI / 2;
    rightCurtain.position.set(1.75, 0.48, 0.015);
    gantryGroup.add(rightCurtain);
    scene.add(gantryGroup);

    // =========================================================================
    // 4. CLICKABLE RAYCAST REGISTRY HELPER
    // =========================================================================
    const pickableTargets: THREE.Object3D[] = [];
    const registerPickable = (rootObj: THREE.Object3D, machineId: InspectableMachineId) => {
      rootObj.traverse((child) => {
        if (child instanceof THREE.Mesh) {
          child.userData.machineId = machineId;
        }
      });
      pickableTargets.push(rootObj);
    };

    // Glowing floor hover & selected highlight rings
    const hoverRingMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.75,
      side: THREE.DoubleSide,
    });
    const hoverRing = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.0, 48), hoverRingMat);
    hoverRing.rotation.x = -Math.PI / 2;
    hoverRing.position.y = 0.025;
    hoverRing.visible = false;
    scene.add(hoverRing);

    const selectedRingMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
    });
    const selectedRing = new THREE.Mesh(new THREE.RingGeometry(0.92, 1.06, 48), selectedRingMat);
    selectedRing.rotation.x = -Math.PI / 2;
    selectedRing.position.y = 0.028;
    selectedRing.visible = false;
    scene.add(selectedRing);

    // =========================================================================
    // 5. ARTICULATED 6-AXIS INDUSTRIAL CNC ROBOTIC ARM (AEROFORGE KR-60)
    // =========================================================================
    const d1 = ROBOT_GEOMETRY_MM.baseHeightD1 / 1000;
    const a1 = ROBOT_GEOMETRY_MM.shoulderOffsetA1 / 1000;
    const l2 = ROBOT_GEOMETRY_MM.upperArmL2 / 1000;
    const l3 = ROBOT_GEOMETRY_MM.forearmL3 / 1000;
    const l4 = ROBOT_GEOMETRY_MM.wristToolL4 / 1000;

    const robotRoot = new THREE.Group();
    robotRoot.scale.setScalar(FACTORY_LAYOUT.robotScale);
    scene.add(robotRoot);

    const basePlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.54, 0.14, 8),
      darkSteelMat,
    );
    basePlate.position.y = 0.07;
    basePlate.castShadow = true;
    basePlate.receiveShadow = true;
    robotRoot.add(basePlate);

    // Anchor bolt studs around base ring
    for (let b = 0; b < 8; b += 1) {
      const ang = (b / 8) * Math.PI * 2;
      const bolt = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.02, 0.04, 6),
        brushedAlumMat,
      );
      bolt.position.set(Math.cos(ang) * 0.44, 0.15, Math.sin(ang) * 0.44);
      robotRoot.add(bolt);
    }

    const pedestalCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 0.24, 18),
      robotServoMat,
    );
    pedestalCol.position.y = 0.24;
    pedestalCol.castShadow = true;
    robotRoot.add(pedestalCol);

    const reachRing = new THREE.Mesh(
      new THREE.RingGeometry(1.18, 1.24, 64),
      new THREE.MeshBasicMaterial({
        color: 0x06b6d4,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
      }),
    );
    reachRing.rotation.x = -Math.PI / 2;
    reachRing.position.y = 0.014;
    robotRoot.add(reachRing);

    const j1Group = new THREE.Group();
    robotRoot.add(j1Group);

    const turretBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.31, 0.22, 20),
      safetyAmberMat,
    );
    turretBody.position.y = 0.42;
    turretBody.castShadow = true;
    j1Group.add(turretBody);

    const shoulderYoke = new THREE.Mesh(
      new THREE.BoxGeometry(0.36, 0.25, 0.38),
      safetyAmberMat,
    );
    shoulderYoke.position.set(a1 * 0.5, d1 - 0.02, 0);
    shoulderYoke.castShadow = true;
    j1Group.add(shoulderYoke);

    const j2MotorDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.15, 0.15, 0.48, 20),
      robotServoMat,
    );
    j2MotorDrum.rotation.x = Math.PI / 2;
    j2MotorDrum.position.set(a1, d1, 0);
    j2MotorDrum.castShadow = true;
    j1Group.add(j2MotorDrum);

    const j2BearingRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.155, 0.022, 12, 24),
      bearingCollarMat,
    );
    j2BearingRing.position.set(a1, d1, 0.23);
    j1Group.add(j2BearingRing);

    const j2Group = new THREE.Group();
    j2Group.position.set(a1, d1, 0);
    j1Group.add(j2Group);

    const boomLeft = new THREE.Mesh(new THREE.BoxGeometry(0.18, l2, 0.08), safetyAmberMat);
    boomLeft.position.set(0, l2 * 0.5, 0.11);
    boomLeft.castShadow = true;
    j2Group.add(boomLeft);

    const boomRight = new THREE.Mesh(new THREE.BoxGeometry(0.18, l2, 0.08), safetyAmberMat);
    boomRight.position.set(0, l2 * 0.5, -0.11);
    boomRight.castShadow = true;
    j2Group.add(boomRight);

    const boomWeb = new THREE.Mesh(new THREE.BoxGeometry(0.12, l2 * 0.86, 0.16), gunmetalMat);
    boomWeb.position.set(-0.02, l2 * 0.48, 0);
    j2Group.add(boomWeb);

    // Articulated corrugated industrial dress-pack cable hose draping along upper boom
    const boomHoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.14, 0.06, 0.14),
      new THREE.Vector3(-0.22, l2 * 0.35, 0.18),
      new THREE.Vector3(-0.2, l2 * 0.72, 0.16),
      new THREE.Vector3(-0.1, l2 * 0.96, 0.12),
    ]);
    const boomHose = new THREE.Mesh(
      new THREE.TubeGeometry(boomHoseCurve, 18, 0.026, 8, false),
      cableHoseMat,
    );
    j2Group.add(boomHose);

    const pistonRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.036, 0.044, l2 * 0.64, 14),
      brushedAlumMat,
    );
    pistonRod.position.set(-0.15, l2 * 0.36, 0);
    j2Group.add(pistonRod);

    const j3MotorDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.13, 0.4, 20),
      robotServoMat,
    );
    j3MotorDrum.rotation.x = Math.PI / 2;
    j3MotorDrum.position.set(0, l2, 0);
    j3MotorDrum.castShadow = true;
    j2Group.add(j3MotorDrum);

    const j3BearingRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.136, 0.02, 12, 24),
      bearingCollarMat,
    );
    j3BearingRing.position.set(0, l2, 0.2);
    j2Group.add(j3BearingRing);

    const j3Group = new THREE.Group();
    j3Group.position.set(0, l2, 0);
    j2Group.add(j3Group);

    const forearmRear = new THREE.Mesh(
      new THREE.BoxGeometry(0.25, 0.28, 0.24),
      robotServoMat,
    );
    forearmRear.position.set(0, -0.04, 0);
    forearmRear.castShadow = true;
    j3Group.add(forearmRear);

    const forearmTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.078, 0.115, l3, 18),
      safetyAmberMat,
    );
    forearmTube.position.set(0, l3 * 0.5, 0);
    forearmTube.castShadow = true;
    j3Group.add(forearmTube);

    // Forearm curved dress-pack conduit hose
    const forearmHoseCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.13, 0.04, 0.06),
      new THREE.Vector3(-0.18, l3 * 0.42, 0.1),
      new THREE.Vector3(-0.12, l3 * 0.85, 0.06),
    ]);
    const forearmHose = new THREE.Mesh(
      new THREE.TubeGeometry(forearmHoseCurve, 14, 0.022, 8, false),
      cableHoseMat,
    );
    j3Group.add(forearmHose);

    const j4Group = new THREE.Group();
    j4Group.position.set(0, l3, 0);
    j3Group.add(j4Group);

    const wristDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.084, 0.084, 0.22, 16),
      robotServoMat,
    );
    wristDrum.rotation.x = Math.PI / 2;
    j4Group.add(wristDrum);

    const wristNeck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.064, 0.076, l4 * 0.52, 16),
      gunmetalMat,
    );
    wristNeck.position.y = l4 * 0.26;
    j4Group.add(wristNeck);

    const j5Group = new THREE.Group();
    j5Group.position.set(0, l4 * 0.52, 0);
    j4Group.add(j5Group);

    const flangePlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.09, 0.076, 0.045, 20),
      brushedAlumMat,
    );
    j5Group.add(flangePlate);

    // Articulated Pneumatic 2-Jaw Parallel Gripper Fingers
    const fingerLeft = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.13, 0.042),
      brushedAlumMat,
    );
    fingerLeft.position.set(-0.048, 0.075, 0);
    j5Group.add(fingerLeft);

    const fingerRight = new THREE.Mesh(
      new THREE.BoxGeometry(0.026, 0.13, 0.042),
      brushedAlumMat,
    );
    fingerRight.position.set(0.048, 0.075, 0);
    j5Group.add(fingerRight);

    const torchNozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.034, l4 * 0.48, 14),
      weldTipMat,
    );
    torchNozzle.position.y = l4 * 0.24;
    j5Group.add(torchNozzle);

    // Secondary Plasma Weld Arc (active during manual Weld Jig / G-Code M03)
    const weldArcGroup = new THREE.Group();
    weldArcGroup.position.y = l4 * 0.49;
    j5Group.add(weldArcGroup);
    const weldCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe }),
    );
    weldArcGroup.add(weldCore);
    const weldHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.14, 16, 16),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.65,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    weldArcGroup.add(weldHalo);
    const weldLight = new THREE.PointLight(0x38bdf8, 4.2, 4.2, 1.4);
    weldArcGroup.add(weldLight);
    weldArcGroup.visible = false;

    registerPickable(robotRoot, 'kr60-robot');

    // Auxiliary Right-Side Laser Seam Jig (for manual Weld Jig & G-Code Sequencer)
    const jigGroup = new THREE.Group();
    jigGroup.position.set(1.32, 0, -0.55);
    const jigPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.84, 0.68), darkSteelMat);
    jigPedestal.position.y = 0.42;
    jigPedestal.castShadow = true;
    jigPedestal.receiveShadow = true;
    jigGroup.add(jigPedestal);
    const jigTop = new THREE.Mesh(new THREE.BoxGeometry(0.84, 0.06, 0.76), gunmetalMat);
    jigTop.position.y = 0.87;
    jigGroup.add(jigTop);
    const jigSeam = new THREE.Mesh(
      new THREE.BoxGeometry(0.38, 0.022, 0.03),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
    );
    jigSeam.position.set(0, 0.92, 0);
    jigGroup.add(jigSeam);
    scene.add(jigGroup);

    // =========================================================================
    // 6. CHAMFERED 5-AXIS CNC MACHINING CENTER (ILLUMINATED INTERIOR + CHUCK)
    // =========================================================================
    const cncRoot = new THREE.Group();
    scene.add(cncRoot);

    // Main angled CNC cabinet positioned right behind the rotary chuck
    const cncCabinet = new THREE.Group();
    cncCabinet.position.set(
      FACTORY_LAYOUT.cncHousingPos.x,
      0,
      FACTORY_LAYOUT.cncHousingPos.z,
    );
    cncCabinet.rotation.y = 0.56;
    cncRoot.add(cncCabinet);

    // Rear & side heavy chamfered enclosure walls (open front machining alcove!)
    const cncBackWall = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.25, 0.62), cncCabinetMat);
    cncBackWall.position.set(0, 1.125, -0.52);
    cncBackWall.castShadow = true;
    cncBackWall.receiveShadow = true;
    cncCabinet.add(cncBackWall);

    const cncLeftWall = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.25, 1.55), cncCabinetMat);
    cncLeftWall.position.set(-0.88, 1.125, -0.05);
    cncLeftWall.castShadow = true;
    cncCabinet.add(cncLeftWall);

    const cncRightWall = new THREE.Mesh(new THREE.BoxGeometry(0.36, 2.25, 1.55), cncCabinetMat);
    cncRightWall.position.set(0.88, 1.125, -0.05);
    cncRightWall.castShadow = true;
    cncCabinet.add(cncRightWall);

    // Chamfered roof hood & lower worktable apron
    const cncRoof = new THREE.Mesh(new THREE.BoxGeometry(2.14, 0.34, 1.66), gunmetalMat);
    cncRoof.position.set(0, 2.15, -0.02);
    cncRoof.castShadow = true;
    cncCabinet.add(cncRoof);

    const cncBasePlinth = new THREE.Mesh(new THREE.BoxGeometry(2.08, 0.76, 1.58), darkSteelMat);
    cncBasePlinth.position.set(0, 0.38, -0.04);
    cncBasePlinth.castShadow = true;
    cncBasePlinth.receiveShadow = true;
    cncCabinet.add(cncBasePlinth);

    // Illuminated polycarbonate viewing side-trim & glowing cyan interior header bar
    const cncHeaderLed = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 0.06, 0.14),
      new THREE.MeshBasicMaterial({ color: 0xe0f2fe }),
    );
    cncHeaderLed.position.set(0, 1.94, 0.45);
    cncCabinet.add(cncHeaderLed);

    const cncAccentFrame = new THREE.Mesh(
      new THREE.BoxGeometry(1.42, 0.08, 0.08),
      new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
    );
    cncAccentFrame.position.set(0, 2.02, 0.78);
    cncCabinet.add(cncAccentFrame);

    // Side polycarbonate inspection glass panels framing the open robot-loading bay
    const cncGlassMat = new THREE.MeshPhysicalMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.22,
      roughness: 0.08,
      metalness: 0.15,
    });
    const glassL = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.12, 0.56), cncGlassMat);
    glassL.position.set(-0.7, 1.38, 0.46);
    cncCabinet.add(glassL);

    const glassR = new THREE.Mesh(new THREE.BoxGeometry(0.04, 1.12, 0.56), cncGlassMat);
    glassR.position.set(0.7, 1.38, 0.46);
    cncCabinet.add(glassR);

    // Side CNC Controller HMI Screen Console
    const hmiScreen = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 0.42, 0.52),
      new THREE.MeshBasicMaterial({ color: 0x0ea5e9 }),
    );
    hmiScreen.position.set(1.08, 1.48, 0.32);
    cncCabinet.add(hmiScreen);

    // Roof Ribbed Thermal Exhaust Radiator Manifold (Glows white-hot on overheat!)
    const exhaustBase = new THREE.Mesh(new THREE.BoxGeometry(1.32, 0.24, 0.96), spindleCoreMat);
    exhaustBase.position.set(0, 2.42, -0.14);
    exhaustBase.castShadow = true;
    cncCabinet.add(exhaustBase);
    for (let fin = -4; fin <= 4; fin += 1) {
      const radiatorFin = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.16, 0.88), spindleCoreMat);
      radiatorFin.position.set(fin * 0.14, 2.58, -0.14);
      cncCabinet.add(radiatorFin);
    }

    // 3-Tier Vertical Industrial Andon Tower on CNC Roof
    const andonPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.03, 0.52, 10),
      darkSteelMat,
    );
    andonPole.position.set(0.84, 2.55, 0.54);
    cncCabinet.add(andonPole);

    const andonGreenMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const andonAmberMat = new THREE.MeshBasicMaterial({ color: 0x3b2004 });
    const andonRedMat = new THREE.MeshBasicMaterial({ color: 0x3f0a0a });

    const andonGreen = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 14), andonGreenMat);
    andonGreen.position.set(0.84, 2.86, 0.54);
    cncCabinet.add(andonGreen);

    const andonAmber = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 14), andonAmberMat);
    andonAmber.position.set(0.84, 2.99, 0.54);
    cncCabinet.add(andonAmber);

    const andonRed = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 14), andonRedMat);
    andonRed.position.set(0.84, 3.12, 0.54);
    cncCabinet.add(andonRed);

    const cncBeaconLight = new THREE.PointLight(0x10b981, 1.6, 5.2, 1.5);
    cncBeaconLight.position.set(0.84, 3.22, 0.54);
    cncCabinet.add(cncBeaconLight);

    // Exact World-Space 5-Axis Rotary Trunnion Chuck & Vertical Moving Spindle Quill
    const cncChuckBase = new THREE.Group();
    cncChuckBase.position.set(
      FACTORY_LAYOUT.cncChuckPos.x,
      0,
      FACTORY_LAYOUT.cncChuckPos.z,
    );
    cncRoot.add(cncChuckBase);

    const chuckPedestal = new THREE.Mesh(
      new THREE.CylinderGeometry(0.36, 0.44, 0.78, 20),
      darkSteelMat,
    );
    chuckPedestal.position.y = 0.39;
    chuckPedestal.castShadow = true;
    cncChuckBase.add(chuckPedestal);

    const rotaryTable = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.34, 0.12, 24),
      brushedAlumMat,
    );
    rotaryTable.position.y = 0.84;
    cncChuckBase.add(rotaryTable);

    // 3 Hydraulic Chuck Clamping Jaws
    for (let j = 0; j < 3; j += 1) {
      const ang = (j / 3) * Math.PI * 2;
      const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.08, 0.06), safetyAmberMat);
      jaw.position.set(Math.cos(ang) * 0.22, 0.94, Math.sin(ang) * 0.22);
      jaw.rotation.y = -ang;
      cncChuckBase.add(jaw);
    }

    // Live Vertical Z-Axis Plunging High-Speed Spindle Quill & Carbide End-Mill
    const spindleHeadGroup = new THREE.Group();
    spindleHeadGroup.position.set(0, 1.65, 0);
    cncChuckBase.add(spindleHeadGroup);

    const spindleCarriage = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.36, 0.34),
      robotServoMat,
    );
    spindleCarriage.position.y = 0.24;
    spindleHeadGroup.add(spindleCarriage);

    const spindleBearingRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.145, 0.022, 12, 24),
      bearingCollarMat,
    );
    spindleBearingRing.rotation.x = Math.PI / 2;
    spindleBearingRing.position.y = 0.05;
    spindleHeadGroup.add(spindleBearingRing);

    const spindleRotor = new THREE.Group();
    const spindleShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.11, 0.085, 0.3, 18),
      spindleCoreMat,
    );
    spindleShaft.position.y = -0.1;
    spindleRotor.add(spindleShaft);

    const carbideTool = new THREE.Mesh(
      new THREE.CylinderGeometry(0.026, 0.022, 0.22, 12),
      weldTipMat,
    );
    carbideTool.position.y = -0.34;
    spindleRotor.add(carbideTool);
    spindleHeadGroup.add(spindleRotor);

    // Interior chamber subtle cool-white worklight
    const cncInteriorLight = new THREE.PointLight(0xe0f2fe, 2.2, 3.8, 1.5);
    cncInteriorLight.position.set(
      FACTORY_LAYOUT.cncChuckPos.x + 0.15,
      1.82,
      FACTORY_LAYOUT.cncChuckPos.z + 0.15,
    );
    cncRoot.add(cncInteriorLight);

    registerPickable(cncRoot, 'cnc-mill');

    // =========================================================================
    // 7. MOTORIZED ROLLER CONVEYOR + AI VISION TUNNEL + PNEUMATIC REJECT PUSHER
    // =========================================================================
    const convGroup = new THREE.Group();
    convGroup.position.set(0, 0, FACTORY_LAYOUT.conveyorZ);
    const convLength = 9.4;

    const railSideA = new THREE.Mesh(new THREE.BoxGeometry(convLength, 0.14, 0.08), darkSteelMat);
    railSideA.position.set(0, 0.75, 0.42);
    railSideA.castShadow = true;
    convGroup.add(railSideA);

    const railSideB = new THREE.Mesh(new THREE.BoxGeometry(convLength, 0.14, 0.08), darkSteelMat);
    railSideB.position.set(0, 0.75, -0.42);
    railSideB.castShadow = true;
    convGroup.add(railSideB);

    // Yellow low-profile guide rails along belt edges
    const guideA = new THREE.Mesh(new THREE.BoxGeometry(convLength - 0.4, 0.035, 0.025), safetyAmberMat);
    guideA.position.set(0, 0.84, 0.39);
    convGroup.add(guideA);

    const guideB = new THREE.Mesh(new THREE.BoxGeometry(6.8, 0.035, 0.025), safetyAmberMat);
    guideB.position.set(-1.1, 0.84, -0.39);
    convGroup.add(guideB);

    for (const lx of [-4.3, -1.8, 0.6, 2.9, 4.35]) {
      for (const lz of [-0.38, 0.38]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.74, 0.08), darkSteelMat);
        leg.position.set(lx, 0.37, lz);
        leg.castShadow = true;
        convGroup.add(leg);
      }
    }

    // 28 Spinning Brushed Aluminum Rollers
    const rollerMeshes: THREE.Mesh[] = [];
    const rollerGeo = new THREE.CylinderGeometry(0.044, 0.044, 0.74, 12);
    rollerGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 28; i += 1) {
      const rx = -4.45 + (i / 27) * 8.4;
      const roller = new THREE.Mesh(rollerGeo, brushedAlumMat);
      roller.position.set(rx, 0.76, 0);
      convGroup.add(roller);
      rollerMeshes.push(roller);
    }

    // Pickup Photo-Eye Laser Sensor Post at X = conveyorPickupX (-0.18)
    const sensorPost = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.24, 0.06), safetyAmberMat);
    sensorPost.position.set(FACTORY_LAYOUT.conveyorPickupX, 0.92, 0.44);
    convGroup.add(sensorPost);
    const pickupBeam = new THREE.Mesh(
      new THREE.CylinderGeometry(0.008, 0.008, 0.82, 8),
      new THREE.MeshBasicMaterial({ color: 0xef4444 }),
    );
    pickupBeam.rotation.x = Math.PI / 2;
    pickupBeam.position.set(FACTORY_LAYOUT.conveyorPickupX, 0.92, 0);
    convGroup.add(pickupBeam);

    // Outbound Shipping Pallet Platform at X = 4.18
    const outPalletBase = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.08, 0.78), palletWoodMat);
    outPalletBase.position.set(FACTORY_LAYOUT.outboundPalletX, 0.78, 0);
    outPalletBase.receiveShadow = true;
    convGroup.add(outPalletBase);

    scene.add(convGroup);

    // AI Optical Vision Inspection Tunnel + Mechanical Red Pneumatic Reject Pusher (Clickable as 'vision-gate')
    const visionGateRoot = new THREE.Group();
    scene.add(visionGateRoot);

    const qaX = FACTORY_LAYOUT.visionArchX;
    const qaZ = FACTORY_LAYOUT.conveyorZ;

    const qaPillarL = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.95, 0.18), gunmetalMat);
    qaPillarL.position.set(qaX, 0.975, qaZ + 0.56);
    qaPillarL.castShadow = true;
    visionGateRoot.add(qaPillarL);

    const qaPillarR = new THREE.Mesh(new THREE.BoxGeometry(0.24, 1.95, 0.18), gunmetalMat);
    qaPillarR.position.set(qaX, 0.975, qaZ - 0.56);
    qaPillarR.castShadow = true;
    visionGateRoot.add(qaPillarR);

    const qaHeader = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.34, 1.36), darkSteelMat);
    qaHeader.position.set(qaX, 1.92, qaZ);
    qaHeader.castShadow = true;
    visionGateRoot.add(qaHeader);

    // Twin Industrial GigE Machine Vision Cameras under arch header
    for (const cz of [-0.18, 0.18]) {
      const camBody = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.075, 0.16, 12), robotServoMat);
      camBody.position.set(qaX, 1.68, qaZ + cz);
      visionGateRoot.add(camBody);
      const ringLed = new THREE.Mesh(
        new THREE.TorusGeometry(0.065, 0.014, 8, 18),
        new THREE.MeshBasicMaterial({ color: 0x10b981 }),
      );
      ringLed.rotation.x = Math.PI / 2;
      ringLed.position.set(qaX, 1.6, qaZ + cz);
      visionGateRoot.add(ringLed);
    }

    // Sweeping Emerald/Crimson Optical Vision Laser Sheet
    const laserCurtainMat = new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const laserCurtain = new THREE.Mesh(new THREE.PlaneGeometry(0.84, 0.98), laserCurtainMat);
    laserCurtain.rotation.y = Math.PI / 2;
    laserCurtain.position.set(qaX, 1.24, qaZ);
    visionGateRoot.add(laserCurtain);

    const qaBeaconMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const qaBeaconMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.085, 0.095, 0.2, 16),
      qaBeaconMat,
    );
    qaBeaconMesh.position.set(qaX, 2.18, qaZ);
    visionGateRoot.add(qaBeaconMesh);

    const qaLight = new THREE.PointLight(0x10b981, 2.1, 4.4, 1.5);
    qaLight.position.set(qaX, 1.56, qaZ);
    visionGateRoot.add(qaLight);

    // Mechanical Red Pneumatic Reject Pusher at X = rejectPusherX (3.10)
    const rejX = FACTORY_LAYOUT.rejectPusherX;
    const pistonMount = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.88, 0.26), darkSteelMat);
    pistonMount.position.set(rejX, 0.44, qaZ + 0.62);
    pistonMount.castShadow = true;
    visionGateRoot.add(pistonMount);

    const pneumaticCylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, 0.56, 16),
      pusherRedMat,
    );
    pneumaticCylinder.rotation.x = Math.PI / 2;
    pneumaticCylinder.position.set(rejX, 0.92, qaZ + 0.72);
    pneumaticCylinder.castShadow = true;
    visionGateRoot.add(pneumaticCylinder);

    // Animated Piston Ram Group (slides along -Z across conveyor when firing!)
    const rejectRamGroup = new THREE.Group();
    rejectRamGroup.position.set(rejX, 0.92, qaZ + 0.44);
    const ramRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.028, 0.028, 0.78, 12),
      brushedAlumMat,
    );
    ramRod.rotation.x = Math.PI / 2;
    ramRod.position.z = 0.26;
    rejectRamGroup.add(ramRod);

    const ramPaddle = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.16, 0.05),
      pusherRedMat,
    );
    ramPaddle.position.z = -0.06;
    ramPaddle.castShadow = true;
    rejectRamGroup.add(ramPaddle);
    visionGateRoot.add(rejectRamGroup);

    // Reject Warning Amber/Red Beacon on Piston Housing
    const rejectBeaconMat = new THREE.MeshBasicMaterial({ color: 0x450a0a });
    const rejectBeacon = new THREE.Mesh(
      new THREE.SphereGeometry(0.065, 12, 12),
      rejectBeaconMat,
    );
    rejectBeacon.position.set(rejX, 1.08, qaZ + 0.72);
    visionGateRoot.add(rejectBeacon);

    // Inclined Steel Scrap Reject Chute feeding Scrap Bin at (3.10, 0, 0.04)
    const chuteBed = new THREE.Mesh(new THREE.BoxGeometry(0.54, 0.04, 0.92), gunmetalMat);
    chuteBed.position.set(rejX, 0.58, qaZ - 0.78);
    chuteBed.rotation.x = 0.44;
    chuteBed.receiveShadow = true;
    visionGateRoot.add(chuteBed);

    for (const sx of [-0.26, 0.26]) {
      const sideLip = new THREE.Mesh(new THREE.BoxGeometry(0.035, 0.12, 0.92), pusherRedMat);
      sideLip.position.set(rejX + sx, 0.63, qaZ - 0.78);
      sideLip.rotation.x = 0.44;
      visionGateRoot.add(sideLip);
    }

    // Open-Top Industrial Steel Scrap Reject Bin
    const binX = FACTORY_LAYOUT.scrapBinPos.x;
    const binZ = FACTORY_LAYOUT.scrapBinPos.z;
    const binFloor = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.06, 0.72), darkSteelMat);
    binFloor.position.set(binX, 0.08, binZ);
    visionGateRoot.add(binFloor);

    const binWalls: Array<[number, number, number, number, number]> = [
      [0.86, 0.42, 0.05, binX, binZ - 0.34],
      [0.86, 0.42, 0.05, binX, binZ + 0.34],
      [0.05, 0.42, 0.72, binX - 0.41, binZ],
      [0.05, 0.42, 0.72, binX + 0.41, binZ],
    ];
    for (const [bw, bh, bd, bx, bz] of binWalls) {
      const wMesh = new THREE.Mesh(new THREE.BoxGeometry(bw, bh, bd), darkSteelMat);
      wMesh.position.set(bx, 0.26, bz);
      wMesh.castShadow = true;
      visionGateRoot.add(wMesh);
    }
    const binRim = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.045, 0.76), pusherRedMat);
    binRim.position.set(binX, 0.48, binZ);
    visionGateRoot.add(binRim);

    registerPickable(visionGateRoot, 'vision-gate');

    // =========================================================================
    // 8. LIVE WORKPIECE 3D MESH POOL (RAW BILLET -> GLEAMING AEROSPACE BRACKET)
    // =========================================================================
    const workpieceGroup = new THREE.Group();
    scene.add(workpieceGroup);

    const wpPocketMat = new THREE.MeshStandardMaterial({
      color: 0x0f172a,
      metalness: 0.72,
      roughness: 0.38,
    });
    const wpCrackMat = new THREE.MeshBasicMaterial({ color: 0xff2b2b });

    interface WorkpiecePoolItem {
      root: THREE.Group;
      rawGroup: THREE.Group;
      machinedGroup: THREE.Group;
      crackMarker: THREE.Mesh;
      rawMat: THREE.MeshStandardMaterial;
      machinedMat: THREE.MeshStandardMaterial;
    }

    const workpiecePool: WorkpiecePoolItem[] = [];
    for (let i = 0; i < 18; i += 1) {
      const rawMat = new THREE.MeshStandardMaterial({
        color: 0x9aa9be,
        metalness: 0.65,
        roughness: 0.42,
      });
      const machinedMat = new THREE.MeshStandardMaterial({
        color: 0xe2ecfa,
        metalness: 0.92,
        roughness: 0.14,
      });
      const pair = createWorkpieceMeshPair(rawMat, machinedMat, wpPocketMat, wpCrackMat);
      pair.root.visible = false;
      workpieceGroup.add(pair.root);
      workpiecePool.push({ ...pair, rawMat, machinedMat });
    }

    // =========================================================================
    // 9. 160 BALLISTIC INCANDESCENT CNC SPARK STREAKS + 48 OVERHEAT SMOKE PUFFS
    // =========================================================================
    const sparkPositions = new Float32Array(SPARK_POOL_SIZE * 2 * 3);
    const sparkColors = new Float32Array(SPARK_POOL_SIZE * 2 * 3);
    const sparkGeo = new THREE.BufferGeometry();
    sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPositions, 3));
    sparkGeo.setAttribute('color', new THREE.BufferAttribute(sparkColors, 3));
    const sparkLineMat = new THREE.LineBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sparkLines = new THREE.LineSegments(sparkGeo, sparkLineMat);
    sparkLines.frustumCulled = false;
    scene.add(sparkLines);

    // Bright incandescent spark core point sprites for extra sparkle glow
    const sparkPointPos = new Float32Array(SPARK_POOL_SIZE * 3);
    const sparkPointColors = new Float32Array(SPARK_POOL_SIZE * 3);
    const sparkPointGeo = new THREE.BufferGeometry();
    sparkPointGeo.setAttribute('position', new THREE.BufferAttribute(sparkPointPos, 3));
    sparkPointGeo.setAttribute('color', new THREE.BufferAttribute(sparkPointColors, 3));
    const sparkPointMat = new THREE.PointsMaterial({
      size: 0.11,
      vertexColors: true,
      transparent: true,
      opacity: 0.96,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const sparkPoints = new THREE.Points(sparkPointGeo, sparkPointMat);
    sparkPoints.frustumCulled = false;
    scene.add(sparkPoints);

    // Incandescent CNC cutter-billet arc-flash core glow sphere
    const cncFlashGroup = new THREE.Group();
    cncFlashGroup.position.set(
      FACTORY_LAYOUT.cncChuckPos.x,
      FACTORY_LAYOUT.cncChuckPos.y + 0.12,
      FACTORY_LAYOUT.cncChuckPos.z,
    );
    const cncFlashCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.085, 14, 14),
      new THREE.MeshBasicMaterial({ color: 0xfffbeb }),
    );
    cncFlashGroup.add(cncFlashCore);
    const cncFlashHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 16, 16),
      new THREE.MeshBasicMaterial({
        color: 0xff8c1a,
        transparent: true,
        opacity: 0.58,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    cncFlashGroup.add(cncFlashHalo);
    scene.add(cncFlashGroup);

    // Overheat dark billowing smoke particle system
    const smokeTex = createSmokeParticleTexture();
    const smokePositions = new Float32Array(SMOKE_POOL_SIZE * 3);
    const smokeGeo = new THREE.BufferGeometry();
    smokeGeo.setAttribute('position', new THREE.BufferAttribute(smokePositions, 3));
    const smokeMat = new THREE.PointsMaterial({
      size: 0.72,
      map: smokeTex,
      color: 0x334155,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    });
    const smokePoints = new THREE.Points(smokeGeo, smokeMat);
    smokePoints.frustumCulled = false;
    smokePoints.visible = false;
    scene.add(smokePoints);

    // =========================================================================
    // 10. TWO AUTONOMOUS AGV FORKLIFTS + LIVE GLOWING CYAN/LIME A* PATH TUBES
    // =========================================================================
    const buildAgvForklift = (accentHex: number, machineId: InspectableMachineId) => {
      const agv = new THREE.Group();
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.06, 0.32, 0.68), agvChassisMat);
      chassis.position.y = 0.22;
      chassis.castShadow = true;
      agv.add(chassis);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.3, 0.64), agvBodyMat);
      hood.position.set(-0.14, 0.52, 0);
      hood.castShadow = true;
      agv.add(hood);

      // Identification LED side accent strip (Cyan for AGV-01, Lime for AGV-02)
      const accentMat = new THREE.MeshBasicMaterial({ color: accentHex });
      for (const sz of [-0.33, 0.33]) {
        const strip = new THREE.Mesh(new THREE.BoxGeometry(0.66, 0.045, 0.02), accentMat);
        strip.position.set(-0.12, 0.44, sz);
        agv.add(strip);
      }

      // Steel Mast & Forks carrying aerospace billet crate
      for (const mz of [-0.22, 0.22]) {
        const mast = new THREE.Mesh(new THREE.BoxGeometry(0.065, 1.02, 0.065), darkSteelMat);
        mast.position.set(0.42, 0.58, mz);
        agv.add(mast);
      }
      for (const fz of [-0.16, 0.16]) {
        const fork = new THREE.Mesh(new THREE.BoxGeometry(0.56, 0.036, 0.08), brushedAlumMat);
        fork.position.set(0.74, 0.14, fz);
        agv.add(fork);
      }
      const crate = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.32, 0.48), brushedAlumMat);
      crate.position.set(0.74, 0.32, 0);
      crate.castShadow = true;
      agv.add(crate);

      // Roof 360° LiDAR Scanner Turret + Rotating Scan Ring + Amber Strobe
      const lidar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.11, 0.13, 0.13, 16),
        darkSteelMat,
      );
      lidar.position.set(-0.12, 0.74, 0);
      agv.add(lidar);

      const lidarRing = new THREE.Mesh(
        new THREE.TorusGeometry(0.125, 0.015, 8, 24),
        accentMat,
      );
      lidarRing.rotation.x = Math.PI / 2;
      lidarRing.position.set(-0.12, 0.76, 0);
      agv.add(lidarRing);

      const strobeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
      const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.065, 12, 12), strobeMat);
      strobe.position.set(-0.12, 0.87, 0);
      agv.add(strobe);

      // Front floor-projected safety blue spotlight patch
      const spotPatch = new THREE.Mesh(
        new THREE.CircleGeometry(0.24, 16),
        new THREE.MeshBasicMaterial({
          color: accentHex,
          transparent: true,
          opacity: 0.3,
          depthWrite: false,
        }),
      );
      spotPatch.rotation.x = -Math.PI / 2;
      spotPatch.position.set(1.25, 0.018, 0);
      agv.add(spotPatch);

      // 4 Industrial Rubber Wheels
      const wheelGeo = new THREE.CylinderGeometry(0.11, 0.11, 0.09, 14);
      wheelGeo.rotateX(Math.PI / 2);
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.85 });
      for (const [wx, wz] of [
        [-0.34, 0.34],
        [0.3, 0.34],
        [-0.34, -0.34],
        [0.3, -0.34],
      ]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, 0.11, wz);
        agv.add(w);
      }

      registerPickable(agv, machineId);
      return { agv, strobeMat, lidarRing };
    };

    const agv1Mesh = buildAgvForklift(0x22d3ee, 'agv-01');
    scene.add(agv1Mesh.agv);
    const agv2Mesh = buildAgvForklift(0x84cc16, 'agv-02');
    scene.add(agv2Mesh.agv);

    // Dynamic 3D Floor Obstacles Group + Live Glowing A* Path Tubes Group
    const obstaclesGroup = new THREE.Group();
    scene.add(obstaclesGroup);

    const agvPathsGroup = new THREE.Group();
    scene.add(agvPathsGroup);

    const pathMatCyan = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.9,
    });
    const pathMatLime = new THREE.MeshBasicMaterial({
      color: 0x84cc16,
      transparent: true,
      opacity: 0.9,
    });

    const rebuildObstacleMeshes = (sim: FactorySimulationState) => {
      while (obstaclesGroup.children.length > 0) {
        const child = obstaclesGroup.children.pop()!;
        child.traverse((obj) => {
          if (obj instanceof THREE.Mesh) obj.geometry.dispose();
        });
      }
      for (const key of sim.obstacles) {
        const { col, row } = parseCellKey(key);
        const wPos = gridToWorld(col, row, sim.gridConfig);
        const crateMesh = buildSafetyPalletMesh(hazardCrateMat, palletWoodMat, darkSteelMat);
        crateMesh.position.set(wPos.x, 0, wPos.z);
        obstaclesGroup.add(crateMesh);
      }
    };

    const rebuildAgvPathMeshes = (sim: FactorySimulationState) => {
      while (agvPathsGroup.children.length > 0) {
        const child = agvPathsGroup.children.pop()!;
        if (child instanceof THREE.Mesh) child.geometry.dispose();
      }
      const mats = [pathMatCyan, pathMatLime];
      sim.agvs.forEach((agv, idx) => {
        if (agv.worldPath.length < 2) return;
        const pts = agv.worldPath.map((p) => new THREE.Vector3(p.x, 0.062 + idx * 0.012, p.z));
        const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.14);
        const tubeGeo = new THREE.TubeGeometry(curve, Math.max(16, pts.length * 6), 0.064, 10, false);
        const tubeMesh = new THREE.Mesh(tubeGeo, mats[idx]);
        agvPathsGroup.add(tubeMesh);

        // Glowing waypoint node beads along the A* route
        for (let k = 1; k < pts.length - 1; k += 2) {
          const bead = new THREE.Mesh(new THREE.SphereGeometry(0.082, 10, 10), mats[idx]);
          bead.position.copy(pts[k]);
          agvPathsGroup.add(bead);
        }

        // Glowing destination goal beacon disc
        const goalPt = pts[pts.length - 1];
        const disc = new THREE.Mesh(new THREE.RingGeometry(0.18, 0.28, 24), mats[idx]);
        disc.rotation.x = -Math.PI / 2;
        disc.position.set(goalPt.x, 0.036, goalPt.z);
        agvPathsGroup.add(disc);
      });
    };

    // =========================================================================
    // 11. INTERACTIVE MODE OVERLAY HELPERS (OBSTACLE GHOST + ROBOT IK ENVELOPE)
    // =========================================================================
    const obstacleGhostMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.42,
      wireframe: false,
    });
    const obstacleGhost = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.42, 0.46), obstacleGhostMat);
    obstacleGhost.visible = false;
    scene.add(obstacleGhost);

    // Translucent Cyan Cylindrical Reach Safety Envelope (visible in Command Robot 3D mode!)
    const envRadiusWorld = (FACTORY_LAYOUT.maxSafeReachMm / 1000) * FACTORY_LAYOUT.robotScale;
    const ikEnvelopeGroup = new THREE.Group();
    const ikCylMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.09,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ikCylinder = new THREE.Mesh(
      new THREE.CylinderGeometry(envRadiusWorld, envRadiusWorld, 1.65, 48, 1, true),
      ikCylMat,
    );
    ikCylinder.position.y = 0.85;
    ikEnvelopeGroup.add(ikCylinder);

    const ikTopRing = new THREE.Mesh(
      new THREE.RingGeometry(envRadiusWorld - 0.04, envRadiusWorld, 64),
      new THREE.MeshBasicMaterial({
        color: 0x38bdf8,
        transparent: true,
        opacity: 0.72,
        side: THREE.DoubleSide,
      }),
    );
    ikTopRing.rotation.x = -Math.PI / 2;
    ikTopRing.position.y = 0.035;
    ikEnvelopeGroup.add(ikTopRing);

    const ikUpperRing = new THREE.Mesh(
      new THREE.TorusGeometry(envRadiusWorld, 0.018, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.6 }),
    );
    ikUpperRing.rotation.x = Math.PI / 2;
    ikUpperRing.position.y = 1.66;
    ikEnvelopeGroup.add(ikUpperRing);
    ikEnvelopeGroup.visible = false;
    scene.add(ikEnvelopeGroup);

    // Glowing 3D Target Reticle Sphere (when user clicks in Command Robot 3D mode!)
    const reticleGroup = new THREE.Group();
    const reticleSphereMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.9,
    });
    const reticleSphere = new THREE.Mesh(new THREE.SphereGeometry(0.085, 18, 18), reticleSphereMat);
    reticleGroup.add(reticleSphere);

    const reticleRingA = new THREE.Mesh(
      new THREE.TorusGeometry(0.16, 0.012, 8, 32),
      reticleSphereMat,
    );
    reticleGroup.add(reticleRingA);

    const reticleRingB = new THREE.Mesh(
      new THREE.TorusGeometry(0.22, 0.01, 8, 32),
      reticleSphereMat,
    );
    reticleRingB.rotation.x = Math.PI / 2;
    reticleGroup.add(reticleRingB);
    reticleGroup.visible = false;
    scene.add(reticleGroup);

    // =========================================================================
    // 12. DIRECT 3D RAYCAST + ORBIT CONTROLS (CLICK VS DRAG DISAMBIGUATION)
    // =========================================================================
    const raycaster = new THREE.Raycaster();
    const pointerNdc = new THREE.Vector2();
    const floorPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const ikWorkPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.96);
    const rayHitPoint = new THREE.Vector3();

    let isDragging = false;
    let pointerDownX = 0;
    let pointerDownY = 0;
    let lastX = 0;
    let lastY = 0;
    let localHoveredMachine: InspectableMachineId | null = null;

    const updateNdc = (e: PointerEvent) => {
      const rect = renderer.domElement.getBoundingClientRect();
      pointerNdc.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      pointerNdc.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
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

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return;
      isDragging = true;
      pointerDownX = e.clientX;
      pointerDownY = e.clientY;
      lastX = e.clientX;
      lastY = e.clientY;
      const offset = camera.position.clone().sub(camControlRef.current.currentLook);
      camControlRef.current.spherical.setFromVector3(offset);
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      updateNdc(e);
      const mode = stateRef.current.floorMode;

      if (isDragging) {
        const moveDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
        if (moveDist > 4) {
          camControlRef.current.isUserOrbiting = true;
          const dx = e.clientX - lastX;
          const dy = e.clientY - lastY;
          const sp = camControlRef.current.spherical;
          sp.theta -= dx * 0.0062;
          sp.phi = Math.min(Math.PI * 0.46, Math.max(0.18, sp.phi - dy * 0.0052));
          camera.position
            .copy(camControlRef.current.currentLook)
            .add(new THREE.Vector3().setFromSpherical(sp));
          camera.lookAt(camControlRef.current.currentLook);
        }
        lastX = e.clientX;
        lastY = e.clientY;
        return;
      }

      // Hover feedback per interactive mode
      if (mode === 'inspect') {
        obstacleGhost.visible = false;
        const hitId = raycastMachine();
        if (hitId !== localHoveredMachine) {
          localHoveredMachine = hitId;
          setHoveredMachine(hitId);
        }
        renderer.domElement.style.cursor = hitId ? 'pointer' : 'grab';
      } else if (mode === 'obstacle') {
        if (localHoveredMachine !== null) {
          localHoveredMachine = null;
          setHoveredMachine(null);
        }
        raycaster.setFromCamera(pointerNdc, camera);
        const sim = simRef.current;
        if (sim && raycaster.ray.intersectPlane(floorPlane, rayHitPoint)) {
          const cell = worldToGrid(rayHitPoint.x, rayHitPoint.z, sim.gridConfig);
          if (cell) {
            const cPos = gridToWorld(cell.col, cell.row, sim.gridConfig);
            obstacleGhost.position.set(cPos.x, 0.21, cPos.z);
            obstacleGhost.visible = true;
            const hasObstacle = sim.obstacles.has(`${cell.col},${cell.row}`);
            obstacleGhostMat.color.setHex(hasObstacle ? 0xef4444 : 0xfbbf24);
            renderer.domElement.style.cursor = 'crosshair';
            return;
          }
        }
        obstacleGhost.visible = false;
        renderer.domElement.style.cursor = 'grab';
      } else if (mode === 'command-ik') {
        obstacleGhost.visible = false;
        if (localHoveredMachine !== null) {
          localHoveredMachine = null;
          setHoveredMachine(null);
        }
        renderer.domElement.style.cursor = 'crosshair';
      }
    };

    const onPointerUp = (e: PointerEvent) => {
      const dragDist = Math.hypot(e.clientX - pointerDownX, e.clientY - pointerDownY);
      isDragging = false;
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if pointer was not captured
      }

      // Genuine click (< 6px drag) -> Execute Direct 3D Floor Interaction!
      if (dragDist < 6) {
        updateNdc(e);
        const mode = stateRef.current.floorMode;
        const sim = simRef.current;
        if (!sim) return;

        if (mode === 'inspect') {
          const hitId = raycastMachine();
          if (hitId) {
            setSelectedMachine(hitId);
            focusCameraOnMachine(hitId);
            syncHudNow();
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
                syncHudNow();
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
            syncHudNow();
          }
        }
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camControlRef.current.isUserOrbiting = true;
      const offset = camera.position.clone().sub(camControlRef.current.currentLook);
      const sp = new THREE.Spherical().setFromVector3(offset);
      sp.radius = Math.min(18.0, Math.max(2.8, sp.radius + e.deltaY * 0.006));
      camera.position
        .copy(camControlRef.current.currentLook)
        .add(new THREE.Vector3().setFromSpherical(sp));
      camera.lookAt(camControlRef.current.currentLook);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(280, Math.floor(entry.contentRect.width));
        const h = Math.max(260, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    let isVisible = true;
    let isDisposed = false;
    let rafId = 0;
    let prevTime = performance.now();
    let elapsed = 0;
    let hudTimer = 0;
    let lastAgvPathSig = '';
    let lastPausedReported = false;
    const fpsSampler = createFpsTelemetrySampler(500);
    let scheduleOrPause = () => {};

    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
        scheduleOrPause();
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    // Initial build of A* paths & obstacles
    if (simRef.current) {
      rebuildObstacleMeshes(simRef.current);
      rebuildAgvPathMeshes(simRef.current);
      obstaclesDirtyRef.current = false;
      pathsDirtyRef.current = false;
    }

    // =========================================================================
    // 13. 60FPS LIVE CLOSED-LOOP ANIMATION & PHYSICS RENDER LOOP
    // =========================================================================
    const tmpColor = new THREE.Color();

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

    const animate = (now: number) => {
      rafId = 0;
      if (isDisposed || !shouldRunRafLoop({ isVisible, isDocumentHidden: document.hidden })) {
        fpsSampler.reset();
        stateRef.current.onFpsTelemetry?.({ fps: 0, frameMs: 0, paused: true });
        return;
      }

      const dt = clampFrameDelta(now, prevTime, 0.05);
      prevTime = now;

      const s = stateRef.current;
      const reducedMotion = reducedMotionRef.current;
      const simDt = s.simPaused ? 0 : reducedMotion ? dt * 0.45 : dt;
      elapsed += simDt;
      hudTimer += dt;

      if (s.simPaused) {
        if (!lastPausedReported) {
          lastPausedReported = true;
          fpsSampler.reset();
          s.onFpsTelemetry?.({ fps: 0, frameMs: 0, paused: true });
        }
      } else {
        if (lastPausedReported) {
          lastPausedReported = false;
          fpsSampler.reset();
        }
        const sample = fpsSampler.record(now);
        if (sample) {
          s.onFpsTelemetry?.(sample);
        }
      }

      const sim = simRef.current;
      if (!sim) {
        if (!isDisposed && shouldRunRafLoop({ isVisible, isDocumentHidden: document.hidden })) {
          rafId = requestAnimationFrame(animate);
        }
        return;
      }

      // A. Step pure deterministic live factory simulation
      const externalOverride = s.robotMode !== 'auto' && sim.robotPhase !== 'command-ik-hold';
      if (simDt > 0) {
        const stepEvents = stepFactorySimulation(sim, simDt, {
          activeFaults: s.activeFaults,
          externalRobotOverride: externalOverride,
          externalAngles: s.jointAngles,
        });

        for (const qa of stepEvents.qaResults) {
          s.onQaInspect(qa.passed);
        }
      }

      // Rebuild obstacles & A* path tubes whenever changed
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

      // B. Smooth camera preset / focus glide
      if (!camControlRef.current.isUserOrbiting) {
        const alpha = frameDamping(5.0, dt);
        camera.position.lerp(camControlRef.current.targetPos, alpha);
        camControlRef.current.currentLook.lerp(camControlRef.current.targetLook, alpha);
        camera.lookAt(camControlRef.current.currentLook);
      }

      // C. Drive 6-Axis KR-60 Robot Kinematics from Live Closed-Loop IK (or Manual/G-Code)
      const a = sim.robotAngles;
      j1Group.rotation.y = a.j1 * DEG2RAD;
      j2Group.rotation.z = -a.j2 * DEG2RAD;
      j3Group.rotation.z = -(Math.PI / 2 + a.j3 * DEG2RAD);
      j4Group.rotation.z = -a.j4 * DEG2RAD;
      j5Group.rotation.y = a.j5 * DEG2RAD;

      const gripOffset = 0.026 + (a.gripper / 100) * 0.044;
      fingerLeft.position.x = -gripOffset;
      fingerRight.position.x = gripOffset;

      // Secondary Plasma Weld Arc (Manual Weld Jig / G-Code M03 mode)
      const showWeld = externalOverride && s.isWelding && !s.activeFaults['conveyor-jam'];
      weldArcGroup.visible = showWeld;
      if (showWeld) {
        weldCore.scale.setScalar(0.8 + 0.45 * Math.sin(elapsed * 42));
        weldHalo.scale.setScalar(0.95 + 0.35 * Math.cos(elapsed * 29));
        weldLight.intensity = 3.8 + 2.2 * Math.sin(elapsed * 52);
      }

      // D. CNC 5-Axis Plunging Spindle, Bearing Vibration Jitter & Andon Tower
      const isOverheat = s.activeFaults['spindle-overheat'] || s.activeFaults['bearing-crack'];
      const vibAmp = s.activeFaults['bearing-crack'] ? 0.028 : s.activeFaults['spindle-overheat'] ? 0.012 : 0;
      const jitterX = vibAmp > 0 ? Math.sin(elapsed * 95) * vibAmp : 0;
      const jitterZ = vibAmp > 0 ? Math.cos(elapsed * 112) * vibAmp : 0;

      spindleHeadGroup.position.set(
        jitterX,
        1.72 - sim.cncSpindlePlunge01 * 0.24,
        jitterZ,
      );
      spindleRotor.rotation.y += dt * (sim.cncCuttingActive ? 28.0 : 5.5);
      rotaryTable.rotation.y += dt * (sim.cncCuttingActive ? 2.4 : 0.2);

      // Flickering warm orange-gold CNC cutting arc-flash light & contact core!
      cncFlashGroup.visible = sim.cncCuttingActive;
      if (sim.cncCuttingActive) {
        cncSparkLight.intensity = 5.4 + 3.4 * Math.sin(elapsed * 58) + 1.6 * Math.cos(elapsed * 89);
        cncFlashCore.scale.setScalar(0.85 + 0.45 * Math.sin(elapsed * 46));
        cncFlashHalo.scale.setScalar(0.95 + 0.35 * Math.cos(elapsed * 37));
      } else {
        cncSparkLight.intensity = Math.max(0, cncSparkLight.intensity - dt * 18);
      }

      const blinkFast = Math.sin(elapsed * 11) > 0;
      const blinkMed = Math.sin(elapsed * 5) > 0;
      const isCrit = s.telemetry.statusLevel === 'critical';
      const isWarn = s.telemetry.statusLevel === 'warning';

      andonGreenMat.color.setHex(!isCrit && !isWarn ? 0x10b981 : 0x063526);
      andonAmberMat.color.setHex(isWarn && blinkMed ? 0xf59e0b : 0x3b2004);
      andonRedMat.color.setHex(isCrit && blinkFast ? 0xef4444 : 0x3f0a0a);
      cncBeaconLight.color.setHex(isCrit ? 0xef4444 : isWarn ? 0xf59e0b : 0x10b981);
      cncBeaconLight.intensity = isCrit ? (blinkFast ? 3.8 : 0.6) : 1.5;

      // Safety light curtain subtle pulse
      curtainPlaneMat.color.setHex(isOverheat || s.activeFaults['conveyor-jam'] ? 0xef4444 : 0x22d3ee);
      curtainPlaneMat.opacity = 0.055 + 0.03 * Math.sin(elapsed * 4.5);

      // E. Motorized Spinning Rollers, Optical Vision Laser Sheet & Pneumatic Reject Piston
      for (const r of rollerMeshes) {
        r.rotation.z = -sim.rollerAngleRad;
      }

      rejectRamGroup.position.z = qaZ + 0.44 - sim.rejectPistonExtension01 * 0.68;
      const pistonFiring = sim.rejectPistonExtension01 > 0.08;
      rejectBeaconMat.color.setHex(
        pistonFiring || (!sim.visionLastPass && sim.visionFlashTimer > 0)
          ? blinkFast
            ? 0xef4444
            : 0xf59e0b
          : 0x3f0a0a,
      );

      if (s.activeFaults['conveyor-jam']) {
        qaBeaconMat.color.setHex(blinkFast ? 0xef4444 : 0x7f1d1d);
        laserCurtainMat.color.setHex(0xef4444);
        laserCurtainMat.opacity = 0.56;
        qaLight.color.setHex(0xef4444);
      } else if (sim.visionFlashTimer > 0) {
        const passHex = sim.visionLastPass ? 0x10b981 : 0xef4444;
        qaBeaconMat.color.setHex(passHex);
        laserCurtainMat.color.setHex(passHex);
        laserCurtainMat.opacity = 0.58;
        qaLight.color.setHex(passHex);
      } else {
        qaBeaconMat.color.setHex(0x10b981);
        laserCurtainMat.color.setHex(0x10b981);
        laserCurtainMat.opacity = 0.28 + 0.14 * Math.sin(elapsed * 7);
        qaLight.color.setHex(0x10b981);
      }

      // F. Sync Live 3D Workpiece Pool (including Raw -> Gleaming Milled Morph + FLIR Heat!)
      const isThermal = s.thermalMode;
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
          const hex = temperatureToIronbowHex(wp.tempC);
          tmpColor.set(hex);
          slot.rawMat.color.copy(tmpColor);
          slot.rawMat.emissive.copy(tmpColor);
          slot.rawMat.emissiveIntensity = wp.tempC > 72 ? 0.95 : 0.36;
          slot.machinedMat.color.copy(tmpColor);
          slot.machinedMat.emissive.copy(tmpColor);
          slot.machinedMat.emissiveIntensity = wp.tempC > 72 ? 1.05 : 0.42;
        } else {
          slot.rawMat.color.setHex(0x9aa9be);
          slot.rawMat.emissive.setHex(0x000000);
          slot.rawMat.emissiveIntensity = 0;
          slot.machinedMat.color.setHex(0xe2ecfa);
          // Freshly milled aerospace bracket has subtle hot-metal sheen right out of CNC!
          if (wp.tempC > 92) {
            slot.machinedMat.emissive.setHex(0xff7a18);
            slot.machinedMat.emissiveIntensity = Math.min(0.6, (wp.tempC - 92) / 55);
          } else {
            slot.machinedMat.emissive.setHex(0x000000);
            slot.machinedMat.emissiveIntensity = 0;
          }
        }
      }

      // G. Update 160 Ballistic Incandescent Spark Streaks BufferGeometry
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
          // Extend tail backward along velocity for vivid blazing molten spark streaks
          const tailX = sp.x - sp.vx * 0.046;
          const tailY = Math.max(0.02, sp.y - sp.vy * 0.046);
          const tailZ = sp.z - sp.vz * 0.046;

          sparkPositions[vIdx] = sp.x;
          sparkPositions[vIdx + 1] = sp.y;
          sparkPositions[vIdx + 2] = sp.z;
          sparkPositions[vIdx + 3] = tailX;
          sparkPositions[vIdx + 4] = tailY;
          sparkPositions[vIdx + 5] = tailZ;

          // Hot white-gold head -> bright orange tail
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

      // H. Update Overheat Dark Smoke Plume BufferGeometry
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
        smokeMat.color.setHex(isThermal ? 0xf97316 : 0x263142);
      }

      // I. Drive Both Autonomous AGVs Along Live A* Paths
      agv1Mesh.agv.position.set(sim.agvs[0].pos.x, 0, sim.agvs[0].pos.z);
      agv1Mesh.agv.rotation.y = sim.agvs[0].yawRad;
      agv1Mesh.strobeMat.color.setHex(
        sim.agvs[0].status === 'blocked'
          ? blinkFast
            ? 0xef4444
            : 0x7f1d1d
          : blinkMed
            ? 0xfbbf24
            : 0x92400e,
      );
      agv1Mesh.lidarRing.rotation.z = elapsed * 4.5;

      agv2Mesh.agv.position.set(sim.agvs[1].pos.x, 0, sim.agvs[1].pos.z);
      agv2Mesh.agv.rotation.y = sim.agvs[1].yawRad;
      agv2Mesh.strobeMat.color.setHex(
        sim.agvs[1].status === 'blocked'
          ? blinkFast
            ? 0xef4444
            : 0x7f1d1d
          : !blinkMed
            ? 0xfbbf24
            : 0x92400e,
      );
      agv2Mesh.lidarRing.rotation.z = -elapsed * 4.5;

      // J. Interactive Hover / Selected Machine Rings + Robot IK Envelope & Target Reticle
      if (localHoveredMachine && s.floorMode === 'inspect') {
        const [hx, hz] = getMachineFloorCenter(localHoveredMachine, sim);
        const rad = MACHINE_FOCUS_VIEWS[localHoveredMachine].radius;
        hoverRing.position.set(hx, 0.028, hz);
        hoverRing.scale.setScalar(rad * (1 + 0.05 * Math.sin(elapsed * 7)));
        hoverRing.visible = true;
      } else {
        hoverRing.visible = false;
      }

      if (s.selectedMachine) {
        const [sx, sz] = getMachineFloorCenter(s.selectedMachine, sim);
        const rad = MACHINE_FOCUS_VIEWS[s.selectedMachine].radius;
        selectedRing.position.set(sx, 0.032, sz);
        selectedRing.scale.setScalar(rad * (1.06 + 0.04 * Math.cos(elapsed * 5)));
        selectedRing.visible = true;
      } else {
        selectedRing.visible = false;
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
        reticleRingA.rotation.x = elapsed * 1.4;
        reticleRingB.rotation.z = -elapsed * 2.2;
        reticleSphereMat.color.setHex(sim.commandIkTarget.reachable ? 0x22d3ee : 0xf59e0b);
      } else {
        reticleGroup.visible = false;
      }

      // K. Real-Time FLIR Ironbow Thermal Overlay vs Studio PBR Mode
      const spindleT = Math.max(
        s.telemetry.spindleTempC,
        sim.cncCuttingActive ? 116 : 62,
      );
      const bearingT = s.telemetry.bearingTempC;
      const weldT = showWeld || sim.cncCuttingActive ? 130 : 68;

      for (const vm of volumetricMats) {
        vm.opacity = isThermal ? 0.0 : 0.042;
      }

      for (const item of trackedMaterials) {
        if (isThermal) {
          let zoneTempC = 30;
          if (item.zone === 'cold') zoneTempC = 29;
          else if (item.zone === 'conveyor') zoneTempC = s.activeFaults['conveyor-jam'] ? 74 : 42;
          else if (item.zone === 'agv') zoneTempC = 52;
          else if (item.zone === 'warm-servo') zoneTempC = 62 + (s.activeFaults['grid-sag'] ? 16 : 0);
          else if (item.zone === 'bearing-joint') {
            zoneTempC = bearingT + (s.activeFaults['bearing-crack'] ? 44 : 10);
          } else if (item.zone === 'spindle-core') {
            zoneTempC = spindleT + (s.activeFaults['spindle-overheat'] ? 22 : 0);
          } else if (item.zone === 'weld-tip') {
            zoneTempC = weldT;
          }

          const hex = temperatureToIronbowHex(zoneTempC);
          tmpColor.set(hex);
          item.mat.color.copy(tmpColor);
          item.mat.emissive.copy(tmpColor);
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
              ? 1.05 + 0.45 * Math.sin(elapsed * 10)
              : 0.45 + 0.25 * Math.sin(elapsed * 18);
          } else if (item.zone === 'bearing-joint' && s.activeFaults['bearing-crack']) {
            item.mat.emissive.setHex(0xef4444);
            item.mat.emissiveIntensity = 1.25 + 0.55 * Math.sin(elapsed * 14);
          }
        }
      }

      // L. Throttled HUD & Robot Angle Sync (~8 Hz -> zero React stutter)
      if (hudTimer >= 0.125) {
        hudTimer = 0;
        syncHudNow();
        if (!externalOverride && s.onLiveRobotSync) {
          s.onLiveRobotSync({
            angles: { ...sim.robotAngles },
            robotPhase: sim.robotPhase,
            cncCuttingActive: sim.cncCuttingActive,
          });
        }
      }

      renderer.render(scene, camera);

      if (!isDisposed && shouldRunRafLoop({ isVisible, isDocumentHidden: document.hidden })) {
        rafId = requestAnimationFrame(animate);
      }
    };

    scheduleOrPause = () => {
      if (isDisposed) return;
      if (shouldRunRafLoop({ isVisible, isDocumentHidden: document.hidden })) {
        if (rafId === 0) {
          prevTime = performance.now();
          fpsSampler.reset();
          lastPausedReported = false;
          rafId = requestAnimationFrame(animate);
        }
      } else {
        if (rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        fpsSampler.reset();
        stateRef.current.onFpsTelemetry?.({ fps: 0, frameMs: 0, paused: true });
      }
    };

    const onVisibilityChange = () => {
      scheduleOrPause();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    scheduleOrPause();

    return () => {
      isDisposed = true;
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      resizeObserver.disconnect();
      io.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh || obj instanceof THREE.LineSegments || obj instanceof THREE.Points) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      bannerTex.dispose();
      hazardTex.dispose();
      smokeTex.dispose();
      if (floorTexRef.current) {
        floorTexRef.current.dispose();
      }
      envMap.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [focusCameraOnMachine, syncHudNow]);

  if (webglFailed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--surface)] p-6 text-center">
        <svg viewBox="0 0 320 180" className="mb-3 h-40 w-72 text-[var(--cyan-bright)]">
          <rect
            x="8"
            y="8"
            width="304"
            height="164"
            rx="8"
            fill="none"
            stroke="currentColor"
            strokeOpacity="0.35"
            strokeDasharray="6 4"
          />
          <path
            d="M90 140 V102 L146 62 L212 78 L234 94"
            fill="none"
            stroke="#f59e0b"
            strokeWidth="6"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="90" cy="102" r="7" fill="currentColor" />
          <circle cx="146" cy="62" r="7" fill="currentColor" />
          <circle cx="212" cy="78" r="6" fill="currentColor" />
          <rect x="44" y="140" width="232" height="12" rx="3" fill="currentColor" fillOpacity="0.25" />
        </svg>
        <p className="font-mono-tech text-xs uppercase tracking-wider text-[var(--muted)]">
          CAD 2D Fallback Active · WebGL Context Unavailable
        </p>
      </div>
    );
  }

  return (
    <div className="relative h-full w-full overflow-hidden">
      {/* Primary 60fps Interactive Three.js WebGL Stage */}
      <div
        ref={containerRef}
        data-testid="factory-3d-stage"
        className="h-full w-full select-none"
        aria-label="AeroForge 3D Smart Factory Interactive Viewport"
      />

      {/* TOP 3-MODE DIRECT INTERACTIVE FLOOR TOOLBAR */}
      <div
        data-testid="interactive-floor-toolbar"
        className="absolute left-2.5 right-2.5 top-2 z-20 flex flex-wrap items-center justify-between gap-1.5 pointer-events-none"
      >
        <div
          className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-[5px] border border-[#38bdf8]/40 bg-[#060f1e]/90 p-1 backdrop-blur-md shadow-[0_4px_16px_rgba(0,0,0,0.45)]"
          role="group"
          aria-label="3D Factory Floor Interactive Modes"
        >
          <button
            type="button"
            data-testid="floor-mode-inspect"
            aria-pressed={floorMode === 'inspect'}
            onClick={() => handleModeSwitch('inspect')}
            className={`inline-flex items-center gap-1 rounded-[3px] px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer ${
              floorMode === 'inspect'
                ? 'bg-[#0ea5e9] text-[#04101f]'
                : 'text-[#cbd5e1] hover:bg-white/10 hover:text-white'
            }`}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3 w-3" aria-hidden="true">
              <circle cx="7" cy="7" r="4.5" />
              <path d="M10.5 10.5L14 14" strokeLinecap="round" />
            </svg>
            <span>{lang === 'vi' ? 'Soi Máy 3D' : 'Inspect Machine'}</span>
          </button>

          <button
            type="button"
            data-testid="floor-mode-obstacle"
            aria-pressed={floorMode === 'obstacle'}
            onClick={() => handleModeSwitch('obstacle')}
            className={`inline-flex items-center gap-1 rounded-[3px] px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer ${
              floorMode === 'obstacle'
                ? 'bg-[#f59e0b] text-[#140a00]'
                : 'text-[#cbd5e1] hover:bg-white/10 hover:text-white'
            }`}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3 w-3" aria-hidden="true">
              <rect x="2.5" y="2.5" width="11" height="11" rx="1" />
              <path d="M3 13L13 3M7 13L13 7M3 9L9 3" />
            </svg>
            <span>{lang === 'vi' ? 'Thả Vật Cản A*' : 'Drop AGV Obstacle'}</span>
          </button>

          <button
            type="button"
            data-testid="floor-mode-command-ik"
            aria-pressed={floorMode === 'command-ik'}
            onClick={() => handleModeSwitch('command-ik')}
            className={`inline-flex items-center gap-1 rounded-[3px] px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase transition-colors cursor-pointer ${
              floorMode === 'command-ik'
                ? 'bg-[#10b981] text-[#03140e]'
                : 'text-[#cbd5e1] hover:bg-white/10 hover:text-white'
            }`}
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-3 w-3" aria-hidden="true">
              <circle cx="8" cy="8" r="5.5" />
              <path d="M8 1.5v3M8 11.5v3M1.5 8h3M11.5 8h3" strokeLinecap="square" />
            </svg>
            <span>{lang === 'vi' ? 'Lệnh Robot 3D' : 'Command Robot 3D'}</span>
          </button>

          {/* Persistent 1-Click Defect Injection Action */}
          <span className="mx-0.5 hidden h-4 w-px bg-white/15 sm:inline-block" aria-hidden="true" />
          <button
            type="button"
            data-testid="stage-inject-defect-btn"
            onClick={handleInjectDefect}
            className="inline-flex items-center gap-1 rounded-[3px] border border-[#ef4444]/65 bg-[#ef4444]/20 px-2 py-1 font-mono-tech text-[9.5px] font-bold uppercase text-[#fca5a5] transition-colors hover:bg-[#dc2626] hover:text-white cursor-pointer"
          >
            <svg viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-3 w-3" aria-hidden="true">
              <path d="M8 2.2L14 13H2L8 2.2Z" strokeLinejoin="round" />
              <path d="M8 6.5v3M8 11.2h.01" strokeLinecap="round" />
            </svg>
            <span className="hidden sm:inline">
              {lang === 'vi' ? 'Bơm Phôi Lỗi' : 'Inject Defective Part'}
            </span>
            <span className="sm:hidden">{lang === 'vi' ? 'Phôi Lỗi' : 'Defect'}</span>
          </button>
        </div>

        {/* Mode-Specific Instant Controls Pill */}
        {floorMode === 'obstacle' && (
          <div className="pointer-events-auto flex flex-wrap items-center gap-1 rounded-[5px] border border-[#f59e0b]/60 bg-[#0d111a]/92 p-1 font-mono-tech text-[9.5px] backdrop-blur-md">
            <button
              type="button"
              data-testid="drop-maze-preset-btn"
              onClick={handleDropMazePreset}
              className="rounded-[3px] bg-[#f59e0b] px-2 py-1 font-bold uppercase text-[#140a00] hover:bg-[#fbbf24] cursor-pointer"
            >
              {lang === 'vi' ? 'Thả Mê Cung Mẫu' : 'Drop Maze Preset'}
            </button>
            <button
              type="button"
              data-testid="clear-obstacles-btn"
              onClick={handleClearObstacles}
              className="rounded-[3px] border border-white/20 bg-white/5 px-2 py-1 font-bold uppercase text-[#e2e8f0] hover:border-white/50 hover:text-white cursor-pointer"
            >
              {lang === 'vi' ? 'Xóa Vật Cản' : 'Clear Obstacles'}
            </button>
          </div>
        )}

        {floorMode === 'command-ik' && (
          <div className="pointer-events-auto flex items-center gap-1.5 rounded-[5px] border border-[#10b981]/60 bg-[#06131c]/92 p-1 font-mono-tech text-[9.5px] backdrop-blur-md">
            <span className="px-1.5 text-[#a7f3d0]">
              {lang === 'vi' ? 'Click trong vùng trụ để chạm đích IK' : 'Click workspace to move KR-60'}
            </span>
            <button
              type="button"
              data-testid="resume-auto-cycle-btn"
              onClick={handleResumeAutoCycle}
              className="rounded-[3px] bg-[#10b981] px-2 py-1 font-bold uppercase text-[#03140e] hover:bg-[#34d399] cursor-pointer"
            >
              {lang === 'vi' ? 'Chạy Lại Chu Trình' : 'Resume Auto Cycle'}
            </button>
          </div>
        )}
      </div>

      {/* TOP-RIGHT AI OPTICAL VISION INSPECTOR PIP HUD */}
      <VisionInspectorPip
        frame={hud.visionFrame}
        lang={lang}
        passedCount={hud.passedCount}
        rejectedCount={hud.rejectedCount}
        onInjectDefect={handleInjectDefect}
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

      {/* LIVE A* PATHFINDING STATS BAR (Cleanly hidden in Command Robot 3D mode to avoid pill collision) */}
      {(floorMode === 'obstacle' || (floorMode === 'inspect' && hud.obstacleCount > 0)) && (
        <div
          data-testid="astar-stats-badge"
          className="pointer-events-none absolute bottom-8 left-1/2 z-20 -translate-x-1/2 rounded-[4px] border border-[#22d3ee]/55 bg-[#050d1a]/92 px-3 py-1 font-mono-tech text-[9.5px] font-bold text-[#e2e8f0] backdrop-blur-md whitespace-nowrap"
        >
          <span className="text-[#fbbf24]">Obstacles: {hud.obstacleCount}</span>
          <span className="mx-1.5 text-white/30">|</span>
          <span className="text-[#38bdf8]">A* Nodes: {hud.lastNodesExplored}</span>
          <span className="mx-1.5 text-white/30">|</span>
          <span className="text-[#a3e635]">Replan: {hud.lastReplanMs.toFixed(2)}ms</span>
          <span className="mx-1.5 text-white/30">|</span>
          <span className="text-[#34d399]">Collisions: {hud.agvCollisions}</span>
        </div>
      )}

      {/* WORKSPACE ENVELOPE WARNING / TARGET RETICLE TELEMETRY (Command Robot 3D Mode) */}
      {floorMode === 'command-ik' && hud.commandIkTarget && (
        <div
          data-testid="ik-command-status-pill"
          className={`pointer-events-none absolute bottom-8 left-1/2 z-20 -translate-x-1/2 rounded-[4px] border px-3 py-1 font-mono-tech text-[9.5px] font-bold backdrop-blur-md whitespace-nowrap ${
            hud.commandIkTarget.reachable
              ? 'border-[#10b981]/75 bg-[#051a14]/92 text-[#6ee7b7]'
              : 'border-[#f59e0b]/85 bg-[#1f1304]/94 text-[#fde68a]'
          }`}
        >
          {hud.commandIkTarget.reachable
            ? `IK LOCKED [${Math.round(hud.commandIkTarget.targetMm.x)}, ${Math.round(hud.commandIkTarget.targetMm.y)}, ${Math.round(hud.commandIkTarget.targetMm.z)}] mm · REACH ${hud.commandIkTarget.distanceMm} mm`
            : `ENVELOPE LIMIT WARNING · TARGET ${hud.commandIkTarget.distanceMm} mm > MAX ${hud.commandIkTarget.maxReachMm} mm (CLAMPED)`}
        </div>
      )}

      {/* HOVER MACHINE CALLOUT TOOLTIP (Inspect Mode) */}
      {floorMode === 'inspect' && hoveredMachine && !selectedMachine && (
        <div className="pointer-events-none absolute bottom-8 left-1/2 z-20 -translate-x-1/2 rounded-[4px] border border-[#38bdf8]/70 bg-[#061121]/92 px-3 py-1 font-mono-tech text-[9.5px] font-bold uppercase tracking-wider text-[#bae6fd] backdrop-blur-md whitespace-nowrap">
          {lang === 'vi' ? 'CLICK ĐỂ SOI: ' : 'CLICK TO INSPECT: '}
          {lang === 'vi'
            ? MACHINE_FOCUS_VIEWS[hoveredMachine].labelVi
            : MACHINE_FOCUS_VIEWS[hoveredMachine].labelEn}
        </div>
      )}
    </div>
  );
}

export default FactoryTwinStage3D;
