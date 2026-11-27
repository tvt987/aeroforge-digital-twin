import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CAMERA_PRESETS } from '../data/factoryCatalog';
import { ROBOT_GEOMETRY_MM } from '../engines/kinematics';
import { temperatureToIronbowHex } from '../engines/factoryTwin';
import type {
  ActiveFaults,
  CameraPresetId,
  JointAnglesDeg,
  OeeTelemetry,
  ThemeMode,
} from '../types/factory';
import {
  createFactoryFloorTexture,
  createGantryBannerTexture,
  createIndustrialBayEnvironment,
} from './factoryEnvironment';

interface FactoryTwinStage3DProps {
  cameraPreset: CameraPresetId;
  thermalMode: boolean;
  theme: ThemeMode;
  jointAngles: JointAnglesDeg;
  isWelding: boolean;
  activeFaults: ActiveFaults;
  telemetry: OeeTelemetry;
  onQaInspect: (passed: boolean) => void;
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

const DEG2RAD = Math.PI / 180;

export function FactoryTwinStage3D({
  cameraPreset,
  thermalMode,
  theme,
  jointAngles,
  isWelding,
  activeFaults,
  telemetry,
  onQaInspect,
}: FactoryTwinStage3DProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const [webglFailed, setWebglFailed] = useState(false);

  // Live reactive refs read inside requestAnimationFrame without re-creating the WebGL context
  const stateRef = useRef({
    thermalMode,
    theme,
    jointAngles,
    isWelding,
    activeFaults,
    telemetry,
    onQaInspect,
  });

  stateRef.current = {
    thermalMode,
    theme,
    jointAngles,
    isWelding,
    activeFaults,
    telemetry,
    onQaInspect,
  };

  // Camera target & spherical orbit refs
  const camControlRef = useRef({
    targetPos: new THREE.Vector3(5.4, 4.4, 6.9),
    targetLook: new THREE.Vector3(0.05, 1.3, 0.55),
    currentLook: new THREE.Vector3(0.05, 1.3, 0.55),
    isUserOrbiting: false,
    spherical: new THREE.Spherical(),
    presetDirty: true,
  });

  useEffect(() => {
    const spec = CAMERA_PRESETS.find((c) => c.id === cameraPreset) ?? CAMERA_PRESETS[0];
    camControlRef.current.targetPos.set(
      spec.position[0],
      spec.position[1],
      spec.position[2],
    );
    camControlRef.current.targetLook.set(
      spec.target[0],
      spec.target[1],
      spec.target[2],
    );
    camControlRef.current.isUserOrbiting = false;
    camControlRef.current.presetDirty = true;
  }, [cameraPreset]);

  // Floor texture regeneration ref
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
    floorMatRef.current.roughness = thermalMode ? 0.88 : isLight ? 0.44 : 0.42;
    floorMatRef.current.metalness = thermalMode ? 0.05 : isLight ? 0.22 : 0.24;
    floorMatRef.current.needsUpdate = true;

    const bgHex = thermalMode
      ? 0x050312
      : isLight
        ? 0x0b1526
        : 0x060a11;
    sceneRef.current.background = new THREE.Color(bgHex);
    sceneRef.current.fog = new THREE.FogExp2(bgHex, thermalMode ? 0.022 : 0.017);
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
      });
    } catch {
      setWebglFailed(true);
      return;
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth || 960, container.clientHeight || 560);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.34;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    sceneRef.current = scene;
    const initLight = stateRef.current.theme === 'light';
    const initBg = stateRef.current.thermalMode
      ? 0x050312
      : initLight
        ? 0x0b1526
        : 0x060a11;
    scene.background = new THREE.Color(initBg);
    scene.fog = new THREE.FogExp2(initBg, 0.017);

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

    // Industrial High-Bay Lighting Rig (Omniverse Studio Grade)
    const hemiLight = new THREE.HemisphereLight(0xdbeafe, 0x1e293b, 1.25);
    scene.add(hemiLight);

    const keyLight = new THREE.DirectionalLight(0xffffff, 2.35);
    keyLight.position.set(6.5, 11.5, 7.5);
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(1024, 1024);
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 28;
    const d = 8.5;
    keyLight.shadow.camera.left = -d;
    keyLight.shadow.camera.right = d;
    keyLight.shadow.camera.top = d;
    keyLight.shadow.camera.bottom = -d;
    keyLight.shadow.bias = -0.0005;
    scene.add(keyLight);

    const rimCyanLight = new THREE.DirectionalLight(0x38bdf8, 1.2);
    rimCyanLight.position.set(-8, 6.0, -5);
    scene.add(rimCyanLight);

    const heroCellSpot = new THREE.PointLight(0xfff1d6, 3.2, 10.5, 1.35);
    heroCellSpot.position.set(1.2, 3.6, 1.4);
    scene.add(heroCellSpot);

    // Thermal material tracker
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

    // Shared industrial PBR materials
    const darkSteelMat = registerMat(
      { color: 0x283548, metalness: 0.68, roughness: 0.34 },
      'cold',
    );
    const gunmetalMat = registerMat(
      { color: 0x3b4a62, metalness: 0.74, roughness: 0.28 },
      'cold',
    );
    const brushedAlumMat = registerMat(
      { color: 0xc2d1e5, metalness: 0.82, roughness: 0.22 },
      'conveyor',
    );
    const safetyAmberMat = registerMat(
      {
        color: 0xff8a00,
        emissive: 0x3a1800,
        emissiveIntensity: 0.28,
        metalness: 0.32,
        roughness: 0.24,
      },
      'warm-servo',
    );
    const robotServoMat = registerMat(
      { color: 0x1e293b, metalness: 0.64, roughness: 0.3 },
      'warm-servo',
    );
    const bearingCollarMat = registerMat(
      {
        color: 0x38bdf8,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.75,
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
        metalness: 0.84,
        roughness: 0.2,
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
      { color: 0xf59e0b, metalness: 0.36, roughness: 0.28 },
      'agv',
    );
    const agvChassisMat = registerMat(
      { color: 0x1e293b, metalness: 0.58, roughness: 0.4 },
      'agv',
    );

    // 1. INDUSTRIAL FACTORY EPOXY FLOOR
    const floorTex = createFactoryFloorTexture(initLight, stateRef.current.thermalMode);
    floorTexRef.current = floorTex;
    const floorMat = new THREE.MeshStandardMaterial({
      map: floorTex,
      roughness: initLight ? 0.44 : 0.42,
      metalness: initLight ? 0.22 : 0.24,
    });
    floorMatRef.current = floorMat;
    const floorMesh = new THREE.Mesh(new THREE.PlaneGeometry(18, 14), floorMat);
    floorMesh.rotation.x = -Math.PI / 2;
    floorMesh.receiveShadow = true;
    scene.add(floorMesh);

    // 2. OPEN-FRONT STRUCTURAL STEEL GANTRY PORTAL & OVERHEAD SCADA BANNER
    // Rear & left portal columns frame the factory bay without obstructing the hero foreground!
    const gantryGroup = new THREE.Group();
    const colPositions: Array<[number, number]> = [
      [-5.8, -3.9],
      [5.8, -3.9],
      [-5.8, 0.8],
    ];
    for (const [cx, cz] of colPositions) {
      const col = new THREE.Mesh(new THREE.BoxGeometry(0.28, 4.9, 0.28), darkSteelMat);
      col.position.set(cx, 2.45, cz);
      col.castShadow = true;
      col.receiveShadow = true;
      gantryGroup.add(col);

      const foot = new THREE.Mesh(new THREE.BoxGeometry(0.58, 0.12, 0.58), gunmetalMat);
      foot.position.set(cx, 0.06, cz);
      gantryGroup.add(foot);
    }

    // Rear longitudinal high-bay header beam + left cantilever gantry rail
    const railBack = new THREE.Mesh(new THREE.BoxGeometry(12.0, 0.28, 0.26), darkSteelMat);
    railBack.position.set(0, 4.78, -3.9);
    gantryGroup.add(railBack);

    const railLeft = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.28, 5.2), darkSteelMat);
    railLeft.position.set(-5.8, 4.78, -1.5);
    gantryGroup.add(railLeft);

    // Overhead yellow bridge crane beam set cleanly in the upper rear bay
    const craneBeam = new THREE.Mesh(new THREE.BoxGeometry(11.6, 0.26, 0.28), safetyAmberMat);
    craneBeam.position.set(0, 4.56, -2.55);
    gantryGroup.add(craneBeam);

    // Overhead high-bay glowing LED light strips (recessed high cleanly above banner)
    const ledMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    for (const lx of [-2.8, 2.8]) {
      const ledBar = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.06, 0.22), ledMat);
      ledBar.position.set(lx, 4.72, -3.3);
      gantryGroup.add(ledBar);
    }

    // Overhead SCADA LED Telemetry Banner centered cleanly on back gantry
    const bannerTex = createGantryBannerTexture();
    const bannerMat = new THREE.MeshBasicMaterial({ map: bannerTex });
    const bannerBoard = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 0.88), bannerMat);
    bannerBoard.position.set(0.2, 3.82, -3.72);
    gantryGroup.add(bannerBoard);

    // Safety Light-Curtain Bollards around the Robot Cell
    const bollardPosts: Array<[number, number]> = [
      [-1.55, -1.65],
      [1.85, -1.65],
      [-1.55, 0.95],
      [1.85, 0.95],
    ];
    for (const [bx, bz] of bollardPosts) {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.95, 12), safetyAmberMat);
      post.position.set(bx, 0.475, bz);
      post.castShadow = true;
      gantryGroup.add(post);

      const cap = new THREE.Mesh(
        new THREE.CylinderGeometry(0.05, 0.05, 0.09, 12),
        new THREE.MeshBasicMaterial({ color: 0x22d3ee }),
      );
      cap.position.set(bx, 0.99, bz);
      gantryGroup.add(cap);
    }
    scene.add(gantryGroup);

    // 3. ARTICULATED 6-AXIS INDUSTRIAL CNC ROBOTIC ARM (AEROFORGE KR-60)
    // Exact millimeter-to-meter scaling aligned 1:1 with src/engines/kinematics.ts
    const d1 = ROBOT_GEOMETRY_MM.baseHeightD1 / 1000;
    const a1 = ROBOT_GEOMETRY_MM.shoulderOffsetA1 / 1000;
    const l2 = ROBOT_GEOMETRY_MM.upperArmL2 / 1000;
    const l3 = ROBOT_GEOMETRY_MM.forearmL3 / 1000;
    const l4 = ROBOT_GEOMETRY_MM.wristToolL4 / 1000;

    const robotRoot = new THREE.Group();
    robotRoot.scale.setScalar(1.22);
    scene.add(robotRoot);

    // Pedestal base bolted to factory floor
    const basePlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.46, 0.52, 0.14, 8),
      darkSteelMat,
    );
    basePlate.position.y = 0.07;
    basePlate.castShadow = true;
    basePlate.receiveShadow = true;
    robotRoot.add(basePlate);

    const pedestalCol = new THREE.Mesh(
      new THREE.CylinderGeometry(0.32, 0.38, 0.24, 18),
      robotServoMat,
    );
    pedestalCol.position.y = 0.24;
    pedestalCol.castShadow = true;
    robotRoot.add(pedestalCol);

    // Subtle glowing floor workspace reach ring
    const reachRingGeo = new THREE.RingGeometry(1.18, 1.24, 64);
    const reachRingMat = new THREE.MeshBasicMaterial({
      color: 0x06b6d4,
      transparent: true,
      opacity: 0.35,
      side: THREE.DoubleSide,
    });
    const reachRing = new THREE.Mesh(reachRingGeo, reachRingMat);
    reachRing.rotation.x = -Math.PI / 2;
    reachRing.position.y = 0.012;
    robotRoot.add(reachRing);

    // J1 Waist Turret Group (rotates around Y)
    const j1Group = new THREE.Group();
    j1Group.position.set(0, 0, 0);
    robotRoot.add(j1Group);

    const turretBody = new THREE.Mesh(
      new THREE.CylinderGeometry(0.28, 0.31, 0.22, 20),
      safetyAmberMat,
    );
    turretBody.position.y = 0.42;
    turretBody.castShadow = true;
    j1Group.add(turretBody);

    // Shoulder offset yoke bridging pedestal to (a1, d1, 0)
    const shoulderYoke = new THREE.Mesh(
      new THREE.BoxGeometry(0.34, 0.24, 0.36),
      safetyAmberMat,
    );
    shoulderYoke.position.set(a1 * 0.5, d1 - 0.02, 0);
    shoulderYoke.castShadow = true;
    j1Group.add(shoulderYoke);

    const j2MotorDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.145, 0.145, 0.46, 20),
      robotServoMat,
    );
    j2MotorDrum.rotation.x = Math.PI / 2;
    j2MotorDrum.position.set(a1, d1, 0);
    j2MotorDrum.castShadow = true;
    j1Group.add(j2MotorDrum);

    const j2BearingRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.152, 0.022, 12, 24),
      bearingCollarMat,
    );
    j2BearingRing.position.set(a1, d1, 0.22);
    j1Group.add(j2BearingRing);

    // J2 Shoulder Pivot Group (located at (a1, d1, 0), rotates around Z by -j2)
    const j2Group = new THREE.Group();
    j2Group.position.set(a1, d1, 0);
    j1Group.add(j2Group);

    // Sculpted dual-ribbed upper arm boom (0 -> L2 along +Y)
    const boomLeft = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, l2, 0.08),
      safetyAmberMat,
    );
    boomLeft.position.set(0, l2 * 0.5, 0.11);
    boomLeft.castShadow = true;
    j2Group.add(boomLeft);

    const boomRight = new THREE.Mesh(
      new THREE.BoxGeometry(0.18, l2, 0.08),
      safetyAmberMat,
    );
    boomRight.position.set(0, l2 * 0.5, -0.11);
    boomRight.castShadow = true;
    j2Group.add(boomRight);

    const boomWeb = new THREE.Mesh(
      new THREE.BoxGeometry(0.12, l2 * 0.85, 0.16),
      gunmetalMat,
    );
    boomWeb.position.set(-0.02, l2 * 0.48, 0);
    j2Group.add(boomWeb);

    // Hydraulic counterbalance piston behind upper arm
    const pistonRod = new THREE.Mesh(
      new THREE.CylinderGeometry(0.038, 0.044, l2 * 0.65, 14),
      brushedAlumMat,
    );
    pistonRod.position.set(-0.15, l2 * 0.36, 0);
    j2Group.add(pistonRod);

    // J3 Elbow Joint Drum + Bearing Telemetry Ring
    const j3MotorDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.125, 0.125, 0.38, 20),
      robotServoMat,
    );
    j3MotorDrum.rotation.x = Math.PI / 2;
    j3MotorDrum.position.set(0, l2, 0);
    j3MotorDrum.castShadow = true;
    j2Group.add(j3MotorDrum);

    const j3BearingRing = new THREE.Mesh(
      new THREE.TorusGeometry(0.132, 0.02, 12, 24),
      bearingCollarMat,
    );
    j3BearingRing.position.set(0, l2, 0.19);
    j2Group.add(j3BearingRing);

    // J3 Elbow Pivot Group (located at (0, L2, 0), rotates around Z by -(PI/2 + j3))
    const j3Group = new THREE.Group();
    j3Group.position.set(0, l2, 0);
    j2Group.add(j3Group);

    // Rear gearbox counterweight + tapered forearm shaft (0 -> L3 along +Y)
    const forearmRear = new THREE.Mesh(
      new THREE.BoxGeometry(0.24, 0.28, 0.22),
      robotServoMat,
    );
    forearmRear.position.set(0, -0.04, 0);
    forearmRear.castShadow = true;
    j3Group.add(forearmRear);

    const forearmTube = new THREE.Mesh(
      new THREE.CylinderGeometry(0.078, 0.112, l3, 18),
      safetyAmberMat,
    );
    forearmTube.position.set(0, l3 * 0.5, 0);
    forearmTube.castShadow = true;
    j3Group.add(forearmTube);

    const dressPackConduit = new THREE.Mesh(
      new THREE.CylinderGeometry(0.024, 0.024, l3 * 0.88, 10),
      darkSteelMat,
    );
    dressPackConduit.position.set(-0.11, l3 * 0.48, 0);
    j3Group.add(dressPackConduit);

    // J4 Wrist Pitch Pivot Group (located at (0, L3, 0), rotates around Z by -j4)
    const j4Group = new THREE.Group();
    j4Group.position.set(0, l3, 0);
    j3Group.add(j4Group);

    const wristDrum = new THREE.Mesh(
      new THREE.CylinderGeometry(0.082, 0.082, 0.22, 16),
      robotServoMat,
    );
    wristDrum.rotation.x = Math.PI / 2;
    j4Group.add(wristDrum);

    const wristNeck = new THREE.Mesh(
      new THREE.CylinderGeometry(0.064, 0.074, l4 * 0.52, 16),
      gunmetalMat,
    );
    wristNeck.position.y = l4 * 0.26;
    j4Group.add(wristNeck);

    // J5 Wrist Roll Flange Group (rotates around local Y axis)
    const j5Group = new THREE.Group();
    j5Group.position.set(0, l4 * 0.52, 0);
    j4Group.add(j5Group);

    const flangePlate = new THREE.Mesh(
      new THREE.CylinderGeometry(0.088, 0.074, 0.045, 20),
      brushedAlumMat,
    );
    j5Group.add(flangePlate);

    // Dual Pneumatic Gripper Fingers (animate open/closed with gripper %)
    const fingerLeft = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.11, 0.032),
      brushedAlumMat,
    );
    fingerLeft.position.set(-0.045, 0.07, 0);
    j5Group.add(fingerLeft);

    const fingerRight = new THREE.Mesh(
      new THREE.BoxGeometry(0.024, 0.11, 0.032),
      brushedAlumMat,
    );
    fingerRight.position.set(0.045, 0.07, 0);
    j5Group.add(fingerRight);

    // Precision Laser Welding Torch Nozzle
    const torchNozzle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.014, 0.034, l4 * 0.48, 14),
      weldTipMat,
    );
    torchNozzle.position.y = l4 * 0.24;
    j5Group.add(torchNozzle);

    // Dynamic Plasma Weld Arc Core + Spark Halo + Light (visible when welding)
    const weldArcGroup = new THREE.Group();
    weldArcGroup.position.y = l4 * 0.49;
    j5Group.add(weldArcGroup);

    const weldCoreMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe });
    const weldCore = new THREE.Mesh(new THREE.SphereGeometry(0.055, 14, 14), weldCoreMat);
    weldArcGroup.add(weldCore);

    const weldHaloMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.65,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const weldHalo = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 16), weldHaloMat);
    weldArcGroup.add(weldHalo);

    const sparkMeshes: THREE.Mesh[] = [];
    const sparkMat = new THREE.MeshBasicMaterial({
      color: 0xfbbf24,
      transparent: true,
      opacity: 0.9,
    });
    for (let i = 0; i < 6; i += 1) {
      const spark = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.06, 0.016), sparkMat);
      weldArcGroup.add(spark);
      sparkMeshes.push(spark);
    }

    const weldLight = new THREE.PointLight(0x38bdf8, 4.5, 4.2, 1.4);
    weldArcGroup.add(weldLight);

    // 4. PRECISION LASER WELDING JIG TABLE (aligned right beneath scaled robot weld arc)
    const jigGroup = new THREE.Group();
    jigGroup.position.set(1.26, 0, -0.44);
    const jigPedestal = new THREE.Mesh(new THREE.BoxGeometry(0.86, 0.86, 0.78), darkSteelMat);
    jigPedestal.position.y = 0.43;
    jigPedestal.castShadow = true;
    jigPedestal.receiveShadow = true;
    jigGroup.add(jigPedestal);

    const jigTop = new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.07, 0.88), gunmetalMat);
    jigTop.position.y = 0.9;
    jigGroup.add(jigTop);

    const aeroWorkpiece = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.14, 0.36),
      brushedAlumMat,
    );
    aeroWorkpiece.position.y = 1.0;
    aeroWorkpiece.castShadow = true;
    jigGroup.add(aeroWorkpiece);

    // Glowing titanium weld seam strip
    const seamMat = new THREE.MeshBasicMaterial({ color: 0x22d3ee });
    const weldSeam = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.022, 0.03), seamMat);
    weldSeam.position.set(0, 1.08, 0);
    jigGroup.add(weldSeam);
    scene.add(jigGroup);

    // 5. CNC 5-AXIS MACHINING CENTER (SPINDLE #2) + ANDON TOWER
    const cncGroup = new THREE.Group();
    cncGroup.position.set(-2.65, 0, -1.25);

    const cncHousing = new THREE.Mesh(new THREE.BoxGeometry(2.1, 2.3, 1.85), gunmetalMat);
    cncHousing.position.y = 1.15;
    cncHousing.castShadow = true;
    cncHousing.receiveShadow = true;
    cncGroup.add(cncHousing);

    // CNC Accent Cyan Door Frame
    const cncTrim = new THREE.Mesh(
      new THREE.BoxGeometry(1.36, 1.24, 0.08),
      new THREE.MeshStandardMaterial({
        color: 0x0e1726,
        emissive: 0x06b6d4,
        emissiveIntensity: 0.25,
        metalness: 0.5,
        roughness: 0.3,
      }),
    );
    cncTrim.position.set(0, 1.32, 0.91);
    cncGroup.add(cncTrim);

    // Interior Glowing Spindle #2 Chamber & Rotating Billet Spindle
    const spindleChamber = new THREE.Mesh(
      new THREE.BoxGeometry(1.16, 1.04, 0.14),
      new THREE.MeshPhysicalMaterial({
        color: 0x1e293b,
        transparent: true,
        opacity: 0.36,
        roughness: 0.1,
        metalness: 0.1,
      }),
    );
    spindleChamber.position.set(0, 1.32, 0.93);
    cncGroup.add(spindleChamber);

    const spindleRotor = new THREE.Group();
    spindleRotor.position.set(0, 1.48, 0.78);
    const spindleShaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.16, 0.14, 0.52, 16),
      spindleCoreMat,
    );
    spindleRotor.add(spindleShaft);
    const spindleFin = new THREE.Mesh(
      new THREE.BoxGeometry(0.42, 0.12, 0.08),
      spindleCoreMat,
    );
    spindleFin.position.y = -0.18;
    spindleRotor.add(spindleFin);
    cncGroup.add(spindleRotor);

    // Thermal Exhaust Heat-Sink Manifold on CNC roof (glows hot during Spindle Overheat!)
    const exhaustRadiator = new THREE.Mesh(
      new THREE.BoxGeometry(1.3, 0.34, 1.1),
      spindleCoreMat,
    );
    exhaustRadiator.position.set(0, 2.47, -0.15);
    exhaustRadiator.castShadow = true;
    cncGroup.add(exhaustRadiator);

    // 3-Tier Vertical Industrial Andon Tower Light
    const andonPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.025, 0.03, 0.55, 10),
      darkSteelMat,
    );
    andonPole.position.set(0.82, 2.55, 0.68);
    cncGroup.add(andonPole);

    const andonGreenMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const andonAmberMat = new THREE.MeshBasicMaterial({ color: 0x451a03 });
    const andonRedMat = new THREE.MeshBasicMaterial({ color: 0x450a0a });

    const andonGreen = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 14), andonGreenMat);
    andonGreen.position.set(0.82, 2.86, 0.68);
    cncGroup.add(andonGreen);

    const andonAmber = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 14), andonAmberMat);
    andonAmber.position.set(0.82, 2.99, 0.68);
    cncGroup.add(andonAmber);

    const andonRed = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 0.12, 14), andonRedMat);
    andonRed.position.set(0.82, 3.12, 0.68);
    cncGroup.add(andonRed);

    const cncBeaconLight = new THREE.PointLight(0x10b981, 1.6, 5.2, 1.5);
    cncBeaconLight.position.set(0.82, 3.2, 0.68);
    cncGroup.add(cncBeaconLight);
    scene.add(cncGroup);

    // 6. ANIMATED PRODUCTION CONVEYOR LINE & OPTICAL QA VISION ARCH
    const convGroup = new THREE.Group();
    convGroup.position.set(0.5, 0, 1.85);
    const convLength = 8.4;

    // Conveyor steel side frames & legs
    const railSideA = new THREE.Mesh(new THREE.BoxGeometry(convLength, 0.14, 0.08), darkSteelMat);
    railSideA.position.set(0, 0.72, 0.44);
    railSideA.castShadow = true;
    convGroup.add(railSideA);

    const railSideB = new THREE.Mesh(new THREE.BoxGeometry(convLength, 0.14, 0.08), darkSteelMat);
    railSideB.position.set(0, 0.72, -0.44);
    railSideB.castShadow = true;
    convGroup.add(railSideB);

    for (const lx of [-3.8, -1.3, 1.3, 3.8]) {
      for (const lz of [-0.4, 0.4]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.72, 0.08), darkSteelMat);
        leg.position.set(lx, 0.36, lz);
        leg.castShadow = true;
        convGroup.add(leg);
      }
    }

    // Conveyor Rollers
    const rollerMeshes: THREE.Mesh[] = [];
    const rollerGeo = new THREE.CylinderGeometry(0.042, 0.042, 0.78, 12);
    rollerGeo.rotateX(Math.PI / 2);
    for (let i = 0; i < 24; i += 1) {
      const rx = -convLength * 0.46 + (i / 23) * (convLength * 0.92);
      const roller = new THREE.Mesh(rollerGeo, brushedAlumMat);
      roller.position.set(rx, 0.72, 0);
      convGroup.add(roller);
      rollerMeshes.push(roller);
    }

    // Sliding CNC Aluminum Workpieces on Conveyor
    interface ConveyorPart {
      mesh: THREE.Group;
      xPos: number;
      inspectedThisPass: boolean;
    }
    const conveyorParts: ConveyorPart[] = [];
    for (let i = 0; i < 6; i += 1) {
      const partGrp = new THREE.Group();
      const baseBlock = new THREE.Mesh(
        new THREE.BoxGeometry(0.38, 0.11, 0.32),
        brushedAlumMat,
      );
      baseBlock.position.y = 0.055;
      baseBlock.castShadow = true;
      partGrp.add(baseBlock);

      const topRib = new THREE.Mesh(
        new THREE.BoxGeometry(0.24, 0.07, 0.2),
        gunmetalMat,
      );
      topRib.position.y = 0.145;
      partGrp.add(topRib);

      const xPos = -3.8 + i * 1.4;
      partGrp.position.set(xPos, 0.76, 0);
      convGroup.add(partGrp);
      conveyorParts.push({ mesh: partGrp, xPos, inspectedThisPass: xPos > 2.65 });
    }

    // Optical QA Vision Inspection Arch at x = 2.65 local (clear panoramic sightline to 6-axis robot!)
    const qaArchX = 2.65;
    const qaPillarL = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.9, 0.16), gunmetalMat);
    qaPillarL.position.set(qaArchX, 0.95, 0.56);
    qaPillarL.castShadow = true;
    convGroup.add(qaPillarL);

    const qaPillarR = new THREE.Mesh(new THREE.BoxGeometry(0.18, 1.9, 0.16), gunmetalMat);
    qaPillarR.position.set(qaArchX, 0.95, -0.56);
    qaPillarR.castShadow = true;
    convGroup.add(qaPillarR);

    const qaHeader = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.28, 1.32), darkSteelMat);
    qaHeader.position.set(qaArchX, 1.88, 0);
    qaHeader.castShadow = true;
    convGroup.add(qaHeader);

    // Glowing Cyan Optical Vision Laser Scan Curtain
    const laserCurtainMat = new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.44,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const laserCurtain = new THREE.Mesh(
      new THREE.PlaneGeometry(0.06, 1.05),
      laserCurtainMat,
    );
    laserCurtain.rotation.y = Math.PI / 2;
    laserCurtain.scale.x = 14;
    laserCurtain.position.set(qaArchX, 1.24, 0);
    convGroup.add(laserCurtain);

    // Optical QA Beacon Dome (Emerald PASS / Crimson REJECT)
    const qaBeaconMat = new THREE.MeshBasicMaterial({ color: 0x10b981 });
    const qaBeaconMesh = new THREE.Mesh(
      new THREE.CylinderGeometry(0.08, 0.09, 0.2, 16),
      qaBeaconMat,
    );
    qaBeaconMesh.position.set(qaArchX, 2.12, 0);
    convGroup.add(qaBeaconMesh);

    const qaLight = new THREE.PointLight(0x22d3ee, 2.0, 4.4, 1.6);
    qaLight.position.set(qaArchX, 1.6, 0);
    convGroup.add(qaLight);
    scene.add(convGroup);

    // 7. TWO AUTONOMOUS AGV SMART FORKLIFTS (AGV-01, AGV-02)
    const buildAgvForklift = () => {
      const agv = new THREE.Group();
      const chassis = new THREE.Mesh(new THREE.BoxGeometry(1.12, 0.36, 0.72), agvChassisMat);
      chassis.position.y = 0.24;
      chassis.castShadow = true;
      agv.add(chassis);

      const hood = new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.32, 0.68), agvBodyMat);
      hood.position.set(-0.14, 0.56, 0);
      hood.castShadow = true;
      agv.add(hood);

      // Steel Mast & Forks carrying CNC billet crate
      const mastL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.1, 0.07), darkSteelMat);
      mastL.position.set(0.46, 0.62, 0.24);
      agv.add(mastL);

      const mastR = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.1, 0.07), darkSteelMat);
      mastR.position.set(0.46, 0.62, -0.24);
      agv.add(mastR);

      const forkL = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.09), brushedAlumMat);
      forkL.position.set(0.8, 0.16, 0.18);
      agv.add(forkL);

      const forkR = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.04, 0.09), brushedAlumMat);
      forkR.position.set(0.8, 0.16, -0.18);
      agv.add(forkR);

      const palletCrate = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.34, 0.54), brushedAlumMat);
      palletCrate.position.set(0.82, 0.36, 0);
      palletCrate.castShadow = true;
      agv.add(palletCrate);

      // Roof LiDAR Turret + Amber Strobe Beacon
      const lidar = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.13, 0.14, 16), darkSteelMat);
      lidar.position.set(-0.12, 0.79, 0);
      agv.add(lidar);

      const strobeMat = new THREE.MeshBasicMaterial({ color: 0xf59e0b });
      const strobe = new THREE.Mesh(new THREE.SphereGeometry(0.075, 12, 12), strobeMat);
      strobe.position.set(-0.12, 0.91, 0);
      agv.add(strobe);

      // 4 industrial wheels
      const wheelGeo = new THREE.CylinderGeometry(0.12, 0.12, 0.1, 14);
      wheelGeo.rotateX(Math.PI / 2);
      const wheelMat = new THREE.MeshStandardMaterial({ color: 0x090d14, roughness: 0.85 });
      for (const [wx, wz] of [
        [-0.36, 0.36],
        [0.32, 0.36],
        [-0.36, -0.36],
        [0.32, -0.36],
      ]) {
        const w = new THREE.Mesh(wheelGeo, wheelMat);
        w.position.set(wx, 0.12, wz);
        agv.add(w);
      }

      return { agv, strobeMat };
    };

    const agv1 = buildAgvForklift();
    agv1.agv.position.set(-2.4, 0, 3.65);
    scene.add(agv1.agv);

    const agv2 = buildAgvForklift();
    agv2.agv.position.set(2.8, 0, 4.35);
    agv2.agv.rotation.y = Math.PI;
    scene.add(agv2.agv);

    // Interactive Pointer Orbit + Scroll Zoom
    let isDragging = false;
    let lastX = 0;
    let lastY = 0;

    const onPointerDown = (e: PointerEvent) => {
      isDragging = true;
      lastX = e.clientX;
      lastY = e.clientY;
      camControlRef.current.isUserOrbiting = true;
      const offset = camera.position.clone().sub(camControlRef.current.currentLook);
      camControlRef.current.spherical.setFromVector3(offset);
      renderer.domElement.setPointerCapture(e.pointerId);
    };

    const onPointerMove = (e: PointerEvent) => {
      if (!isDragging) return;
      const dx = e.clientX - lastX;
      const dy = e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;

      const sp = camControlRef.current.spherical;
      sp.theta -= dx * 0.0065;
      sp.phi = Math.min(Math.PI * 0.46, Math.max(0.18, sp.phi - dy * 0.0055));
      camera.position.copy(camControlRef.current.currentLook).add(
        new THREE.Vector3().setFromSpherical(sp),
      );
      camera.lookAt(camControlRef.current.currentLook);
    };

    const onPointerUp = (e: PointerEvent) => {
      isDragging = false;
      try {
        renderer.domElement.releasePointerCapture(e.pointerId);
      } catch {
        // ignore if pointer not captured
      }
    };

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      camControlRef.current.isUserOrbiting = true;
      const offset = camera.position.clone().sub(camControlRef.current.currentLook);
      const sp = new THREE.Spherical().setFromVector3(offset);
      sp.radius = Math.min(16.5, Math.max(3.2, sp.radius + e.deltaY * 0.006));
      camera.position.copy(camControlRef.current.currentLook).add(
        new THREE.Vector3().setFromSpherical(sp),
      );
      camera.lookAt(camControlRef.current.currentLook);
    };

    renderer.domElement.addEventListener('pointerdown', onPointerDown);
    renderer.domElement.addEventListener('pointermove', onPointerMove);
    renderer.domElement.addEventListener('pointerup', onPointerUp);
    renderer.domElement.addEventListener('pointercancel', onPointerUp);
    renderer.domElement.addEventListener('wheel', onWheel, { passive: false });

    // ResizeObserver for responsive container sizing
    const resizeObserver = new ResizeObserver((entries) => {
      for (const entry of entries) {
        const w = Math.max(300, Math.floor(entry.contentRect.width));
        const h = Math.max(260, Math.floor(entry.contentRect.height));
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        renderer.setSize(w, h);
      }
    });
    resizeObserver.observe(container);

    // IntersectionObserver GPU throttle when offscreen
    let isVisible = true;
    const io = new IntersectionObserver(
      (entries) => {
        isVisible = entries[0]?.isIntersecting ?? true;
      },
      { threshold: 0.05 },
    );
    io.observe(container);

    // Animation loop
    let rafId = 0;
    let prevTime = performance.now();
    let elapsed = 0;
    let qaFlashTimer = 0;
    let qaLastPass = true;
    let qaInspectCounter = 0;

    const tmpColor = new THREE.Color();

    const animate = (now: number) => {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      if (!isVisible) return;
      elapsed += dt;

      const s = stateRef.current;

      // 1. Smooth camera preset interpolation
      if (!camControlRef.current.isUserOrbiting) {
        const alpha = 1 - Math.exp(-5.0 * dt);
        camera.position.lerp(camControlRef.current.targetPos, alpha);
        camControlRef.current.currentLook.lerp(camControlRef.current.targetLook, alpha);
        camera.lookAt(camControlRef.current.currentLook);
      }

      // 2. Drive 6-Axis Robot Kinematics (1:1 analytical mapping with src/engines/kinematics.ts)
      const a = s.jointAngles;
      j1Group.rotation.y = a.j1 * DEG2RAD;
      j2Group.rotation.z = -a.j2 * DEG2RAD;
      j3Group.rotation.z = -(Math.PI / 2 + a.j3 * DEG2RAD);
      j4Group.rotation.z = -a.j4 * DEG2RAD;
      j5Group.rotation.y = a.j5 * DEG2RAD;

      // Gripper fingers spread 0.025m (closed) -> 0.068m (open)
      const gripOffset = 0.024 + (a.gripper / 100) * 0.044;
      fingerLeft.position.x = -gripOffset;
      fingerRight.position.x = gripOffset;

      // Laser Welding Plasma Arc & Sparks
      const showWeld = s.isWelding && !s.activeFaults['conveyor-jam'];
      weldArcGroup.visible = showWeld;
      if (showWeld) {
        const pulse = 0.8 + 0.45 * Math.sin(elapsed * 42);
        weldCore.scale.setScalar(pulse);
        weldHalo.scale.setScalar(0.95 + 0.35 * Math.cos(elapsed * 29));
        weldLight.intensity = 3.8 + 2.4 * Math.sin(elapsed * 52);
        sparkMeshes.forEach((sp, idx) => {
          const phase = (elapsed * 5.2 + idx * 0.43) % 1;
          const ang = idx * ((Math.PI * 2) / sparkMeshes.length) + elapsed * 3.1;
          const rad = 0.05 + phase * 0.24;
          sp.position.set(
            Math.cos(ang) * rad,
            -phase * 0.14,
            Math.sin(ang) * rad,
          );
          sp.rotation.set(ang, phase * 4, ang * 0.5);
          sp.scale.setScalar(Math.max(0.15, 1 - phase));
        });
      }

      // 3. CNC Spindle #2 Rotor & Andon Status Tower
      const spindleSpinRate = s.activeFaults['grid-sag'] ? 7.5 : 16.0;
      spindleRotor.rotation.y += dt * spindleSpinRate;

      const blinkFast = Math.sin(elapsed * 10) > 0;
      const blinkMed = Math.sin(elapsed * 5) > 0;
      const isCrit = s.telemetry.statusLevel === 'critical';
      const isWarn = s.telemetry.statusLevel === 'warning';

      andonGreenMat.color.setHex(!isCrit && !isWarn ? 0x10b981 : 0x063526);
      andonAmberMat.color.setHex(isWarn && blinkMed ? 0xf59e0b : 0x3b2004);
      andonRedMat.color.setHex(isCrit && blinkFast ? 0xef4444 : 0x3f0a0a);
      cncBeaconLight.color.setHex(isCrit ? 0xef4444 : isWarn ? 0xf59e0b : 0x10b981);
      cncBeaconLight.intensity = isCrit ? (blinkFast ? 3.6 : 0.6) : 1.5;

      // 4. Conveyor Belt, Rollers & Optical QA Vision Inspection Arch
      const beltSpeed = s.telemetry.conveyorSpeedMps;
      for (const r of rollerMeshes) {
        r.rotation.z -= dt * beltSpeed * 4.5;
      }

      const jamActive = s.activeFaults['conveyor-jam'];
      for (const part of conveyorParts) {
        if (!jamActive) {
          part.xPos += dt * beltSpeed * 1.15;
          if (part.xPos > 4.0) {
            part.xPos = -4.1;
            part.inspectedThisPass = false;
          }
          // Trigger Optical QA Vision Arch inspection as part crosses qaArchX (1.75)
          if (!part.inspectedThisPass && part.xPos >= qaArchX) {
            part.inspectedThisPass = true;
            qaInspectCounter += 1;
            const defectRate =
              s.activeFaults['bearing-crack'] || s.activeFaults['spindle-overheat']
                ? 4
                : 14;
            const passed = qaInspectCounter % defectRate !== 0;
            qaLastPass = passed;
            qaFlashTimer = 0.75;
            s.onQaInspect(passed);
          }
        }
        part.mesh.position.x = part.xPos;
      }

      if (qaFlashTimer > 0) {
        qaFlashTimer = Math.max(0, qaFlashTimer - dt);
      }

      if (jamActive) {
        qaBeaconMat.color.setHex(blinkFast ? 0xef4444 : 0x7f1d1d);
        laserCurtainMat.color.setHex(0xef4444);
        laserCurtainMat.opacity = 0.52;
        qaLight.color.setHex(0xef4444);
      } else if (qaFlashTimer > 0) {
        const passHex = qaLastPass ? 0x10b981 : 0xef4444;
        qaBeaconMat.color.setHex(passHex);
        laserCurtainMat.color.setHex(passHex);
        laserCurtainMat.opacity = 0.48;
        qaLight.color.setHex(passHex);
      } else {
        qaBeaconMat.color.setHex(0x10b981);
        laserCurtainMat.color.setHex(0x22d3ee);
        laserCurtainMat.opacity = 0.25 + 0.12 * Math.sin(elapsed * 6);
        qaLight.color.setHex(0x22d3ee);
      }

      // 5. Autonomous AGV Smart Forklifts Patrol Loop
      const agvSpeedScale = s.activeFaults['grid-sag'] || jamActive ? 0.38 : 1.0;
      const p1 = Math.sin(elapsed * 0.42 * agvSpeedScale);
      const dir1 = Math.cos(elapsed * 0.42 * agvSpeedScale) >= 0 ? 0 : Math.PI;
      agv1.agv.position.x = p1 * 3.8;
      agv1.agv.rotation.y = dir1;
      agv1.strobeMat.color.setHex(blinkMed ? 0xfbbf24 : 0x92400e);

      const p2 = Math.cos(elapsed * 0.34 * agvSpeedScale + 0.8);
      const dir2 = -Math.sin(elapsed * 0.34 * agvSpeedScale + 0.8) >= 0 ? 0 : Math.PI;
      agv2.agv.position.x = p2 * 3.9;
      agv2.agv.rotation.y = dir2;
      agv2.strobeMat.color.setHex(!blinkMed ? 0xfbbf24 : 0x92400e);

      // 6. Real-Time Thermal Infrared Overlay (FLIR Ironbow) vs PBR Industrial Studio
      const isThermal = s.thermalMode;
      const spindleT = s.telemetry.spindleTempC;
      const bearingT = s.telemetry.bearingTempC;
      const weldT = showWeld ? 128 : 66;

      for (const item of trackedMaterials) {
        if (isThermal) {
          let zoneTempC = 32;
          if (item.zone === 'cold') zoneTempC = 30;
          else if (item.zone === 'conveyor') zoneTempC = jamActive ? 74 : 44;
          else if (item.zone === 'agv') zoneTempC = 51;
          else if (item.zone === 'warm-servo') zoneTempC = 58 + (s.activeFaults['grid-sag'] ? 16 : 0);
          else if (item.zone === 'bearing-joint') zoneTempC = bearingT + (s.activeFaults['bearing-crack'] ? 32 : 8);
          else if (item.zone === 'spindle-core') zoneTempC = spindleT;
          else if (item.zone === 'weld-tip') zoneTempC = weldT;

          const hex = temperatureToIronbowHex(zoneTempC);
          tmpColor.set(hex);
          item.mat.color.copy(tmpColor);
          item.mat.emissive.copy(tmpColor);
          item.mat.emissiveIntensity = zoneTempC > 75 ? 0.92 : 0.42;
          item.mat.metalness = 0.08;
          item.mat.roughness = 0.78;
        } else {
          item.mat.color.copy(item.baseColor);
          item.mat.emissive.copy(item.baseEmissive);
          item.mat.emissiveIntensity = item.baseEmissiveIntensity;
          item.mat.metalness = item.baseMetalness;
          item.mat.roughness = item.baseRoughness;

          // Subtle physical fault heat glow even in PBR studio mode
          if (item.zone === 'spindle-core' && s.activeFaults['spindle-overheat']) {
            item.mat.emissive.setHex(0xef4444);
            item.mat.emissiveIntensity = 0.85 + 0.4 * Math.sin(elapsed * 8);
          } else if (item.zone === 'bearing-joint' && s.activeFaults['bearing-crack']) {
            item.mat.emissive.setHex(0xef4444);
            item.mat.emissiveIntensity = 1.15 + 0.5 * Math.sin(elapsed * 12);
          }
        }
      }

      renderer.render(scene, camera);
    };

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      resizeObserver.disconnect();
      io.disconnect();
      renderer.domElement.removeEventListener('pointerdown', onPointerDown);
      renderer.domElement.removeEventListener('pointermove', onPointerMove);
      renderer.domElement.removeEventListener('pointerup', onPointerUp);
      renderer.domElement.removeEventListener('pointercancel', onPointerUp);
      renderer.domElement.removeEventListener('wheel', onWheel);

      scene.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();
          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
      bannerTex.dispose();
      if (floorTexRef.current) {
        floorTexRef.current.dispose();
      }
      envMap.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, []);

  if (webglFailed) {
    return (
      <div className="flex h-full w-full flex-col items-center justify-center bg-[var(--surface)] p-6 text-center">
        <svg viewBox="0 0 320 180" className="mb-3 h-40 w-72 text-[var(--cyan-bright)]">
          <rect x="8" y="8" width="304" height="164" rx="8" fill="none" stroke="currentColor" strokeOpacity="0.35" strokeDasharray="6 4" />
          <path d="M90 140 V102 L146 62 L212 78 L234 94" fill="none" stroke="#f59e0b" strokeWidth="6" strokeLinecap="round" strokeLinejoin="round" />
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
    <div
      ref={containerRef}
      data-testid="factory-3d-stage"
      className="h-full w-full cursor-grab active:cursor-grabbing select-none"
      aria-label="AeroForge 3D Smart Factory Interactive Viewport"
    />
  );
}

export default FactoryTwinStage3D;
