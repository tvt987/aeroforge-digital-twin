import * as THREE from 'three';
import {
  createArchitecturalConcretePbr,
  createBayLaserGridFloorMaterial,
  createBayThermalFieldMaterial,
  createBrushedMetalPbr,
  createForgedCarbonPbr,
  createIndustrialEpoxyFloorPbr,
  createInteriorParallaxMaterial,
  createKukaPowderCoatPbr,
  createPlasmaSparkArcMaterial,
  createSectionCutawayMaterial,
  createVolumetricFieldMaterial,
  type DisposableRegistry,
  type PbrTextureStack,
} from '../graphics';
import { FACTORY_LAYOUT, type InspectableMachineId } from '../engines/factoryLiveSimulation';
import { ROBOT_GEOMETRY_MM } from '../engines/kinematics';

export interface ThermalTrackedMat {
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

/**
 * Field-Hardening Rule 2: World-space box-UV normalizer for ExtrudeGeometry and
 * LatheGeometry so top and vertical faces maintain matching texel density with zero banding.
 */
export function normalizeBoxUvs(geo: THREE.BufferGeometry, texelScale = 0.55): THREE.BufferGeometry {
  geo.computeVertexNormals();
  const pos = geo.getAttribute('position');
  const norm = geo.getAttribute('normal');
  if (!pos || !norm) return geo;

  const uvs = new Float32Array(pos.count * 2);
  for (let i = 0; i < pos.count; i += 1) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const ax = Math.abs(norm.getX(i));
    const ay = Math.abs(norm.getY(i));
    const az = Math.abs(norm.getZ(i));

    let u = 0;
    let v = 0;
    if (ay >= ax && ay >= az) {
      u = x * texelScale;
      v = z * texelScale;
    } else if (ax >= ay && ax >= az) {
      u = z * texelScale;
      v = y * texelScale;
    } else {
      u = x * texelScale;
      v = y * texelScale;
    }
    uvs[i * 2] = u;
    uvs[i * 2 + 1] = v;
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  return geo;
}

/**
 * Creates a rounded chamfered 2D rectangular Shape centered at (0,0) for sculpted extrusions.
 */
function createRoundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const hw = w * 0.5;
  const hh = h * 0.5;
  const rad = Math.min(r, hw * 0.45, hh * 0.45);
  const s = new THREE.Shape();
  s.moveTo(-hw + rad, -hh);
  s.lineTo(hw - rad, -hh);
  s.quadraticCurveTo(hw, -hh, hw, -hh + rad);
  s.lineTo(hw, hh - rad);
  s.quadraticCurveTo(hw, hh, hw - rad, hh);
  s.lineTo(-hw + rad, hh);
  s.quadraticCurveTo(-hw, hh, -hw, hh - rad);
  s.lineTo(-hw, -hh + rad);
  s.quadraticCurveTo(-hw, -hh, -hw + rad, -hh);
  return s;
}

/**
 * Creates an industrial structural I-beam cross-section Shape for bay columns and gantry rails.
 */
function createIBeamShape(w: number, d: number, flangeT: number, webT: number): THREE.Shape {
  const hw = w * 0.5;
  const hd = d * 0.5;
  const hweb = webT * 0.5;
  const s = new THREE.Shape();
  s.moveTo(-hw, -hd);
  s.lineTo(hw, -hd);
  s.lineTo(hw, -hd + flangeT);
  s.lineTo(hweb, -hd + flangeT);
  s.lineTo(hweb, hd - flangeT);
  s.lineTo(hw, hd - flangeT);
  s.lineTo(hw, hd);
  s.lineTo(-hw, hd);
  s.lineTo(-hw, hd - flangeT);
  s.lineTo(-hweb, hd - flangeT);
  s.lineTo(-hweb, -hd + flangeT);
  s.lineTo(-hw, -hd + flangeT);
  s.closePath();
  return s;
}

/**
 * Creates a tapered chamfered robotic casting arm geometry (KR-60 upper boom / cast shroud).
 */
function createTaperedBoomGeometry(
  length: number,
  bottomW: number,
  topW: number,
  thickness: number,
): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const hb = bottomW * 0.5;
  const ht = topW * 0.5;
  s.moveTo(-hb, 0);
  s.lineTo(hb, 0);
  s.quadraticCurveTo(hb * 0.92, length * 0.45, ht, length);
  s.lineTo(-ht, length);
  s.quadraticCurveTo(-hb * 0.92, length * 0.45, -hb, 0);
  s.closePath();

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.016,
    bevelSize: 0.014,
    bevelSegments: 2,
    curveSegments: 8,
  });
  geo.translate(0, 0, -thickness * 0.5);
  return normalizeBoxUvs(geo, 1.2);
}

export interface AeroForgeMaterialKit {
  pbrStacks: PbrTextureStack[];
  trackedMaterials: ThermalTrackedMat[];
  darkSteelMat: THREE.MeshStandardMaterial;
  gunmetalMat: THREE.MeshStandardMaterial;
  cncCabinetMat: THREE.MeshStandardMaterial;
  brushedAlumMat: THREE.MeshStandardMaterial;
  safetyAmberMat: THREE.MeshStandardMaterial;
  robotServoMat: THREE.MeshStandardMaterial;
  cableHoseMat: THREE.MeshStandardMaterial;
  bearingCollarMat: THREE.MeshStandardMaterial;
  spindleCoreMat: THREE.MeshStandardMaterial;
  weldTipMat: THREE.MeshStandardMaterial;
  agvBodyMat: THREE.MeshStandardMaterial;
  agvChassisMat: THREE.MeshStandardMaterial;
  pusherRedMat: THREE.MeshStandardMaterial;
  concreteWallMat: THREE.MeshStandardMaterial;
  bronzeFlangeMat: THREE.MeshStandardMaterial;
  palletWoodMat: THREE.MeshStandardMaterial;
  // Custom GLSL Shader Materials (>= 6 active shaders!)
  plasmaWeldMat: THREE.ShaderMaterial;
  cncPlasmaConeMat: THREE.ShaderMaterial;
  thermalShroudMat: THREE.ShaderMaterial;
  opticalCurtainMat: THREE.ShaderMaterial;
  agvLidarFanMat: THREE.ShaderMaterial;
  mezzanineParallaxMat: THREE.ShaderMaterial;
  cncCutawayMat: THREE.ShaderMaterial;
  safetyBarrierMat: THREE.ShaderMaterial;
}

export function createAeroForgeMaterialKit(
  registry: DisposableRegistry,
  isSwiftShader: boolean,
): AeroForgeMaterialKit {
  const anisotropy = isSwiftShader ? 1 : 8;
  const texSize: 256 | 512 = isSwiftShader ? 256 : 512;

  const titaniumPbr = createBrushedMetalPbr({
    preset: 'brushed-titanium',
    size: texSize,
    repeatX: 2,
    repeatY: 2,
    normalStrength: 0.52,
    anisotropy,
    registry,
  });
  const obsidianPbr = createBrushedMetalPbr({
    preset: 'anodized-obsidian',
    size: texSize,
    repeatX: 2,
    repeatY: 2,
    normalStrength: 0.5,
    anisotropy,
    registry,
  });
  const bronzePbr = createBrushedMetalPbr({
    preset: 'fluted-bronze',
    flutedRibs: 16,
    size: texSize,
    repeatX: 2,
    repeatY: 2,
    normalStrength: 0.62,
    anisotropy,
    registry,
  });
  const kukaAmberPbr = createKukaPowderCoatPbr({
    size: 256,
    repeatX: 2,
    repeatY: 2,
    normalStrength: 0.45,
    anisotropy,
    registry,
  });
  const carbonPbr = createForgedCarbonPbr({
    pattern: 'twill',
    size: 256,
    repeatX: 3,
    repeatY: 3,
    normalStrength: 0.5,
    anisotropy,
    registry,
  });
  const concretePbr = createArchitecturalConcretePbr({
    size: texSize,
    repeatX: 4,
    repeatY: 2,
    normalStrength: 0.58,
    anisotropy,
    registry,
  });
  const epoxyPbr = createIndustrialEpoxyFloorPbr({
    size: texSize,
    repeatX: 6,
    repeatY: 5,
    normalStrength: 0.48,
    anisotropy,
    registry,
  });

  const pbrStacks = [
    titaniumPbr,
    obsidianPbr,
    bronzePbr,
    kukaAmberPbr,
    carbonPbr,
    concretePbr,
    epoxyPbr,
  ];

  const trackedMaterials: ThermalTrackedMat[] = [];
  const registerMat = (
    params: THREE.MeshStandardMaterialParameters,
    zone: ThermalTrackedMat['zone'],
  ): THREE.MeshStandardMaterial => {
    const mat = new THREE.MeshStandardMaterial(params);
    if (mat.normalMap) {
      mat.normalScale.set(0.24, 0.24);
    }
    trackedMaterials.push({
      mat,
      baseColor: mat.color.clone(),
      baseEmissive: mat.emissive.clone(),
      baseEmissiveIntensity: mat.emissiveIntensity,
      baseMetalness: mat.metalness,
      baseRoughness: mat.roughness,
      zone,
    });
    return registry.track(mat);
  };

  const darkSteelMat = registerMat(
    {
      color: 0x4e5666,
      map: obsidianPbr.map,
      normalMap: obsidianPbr.normalMap,
      roughnessMap: obsidianPbr.roughnessMap,
      metalnessMap: obsidianPbr.metalnessMap,
      metalness: 0.72,
      roughness: 0.34,
    },
    'cold',
  );

  const gunmetalMat = registerMat(
    {
      color: 0x677082,
      map: titaniumPbr.map,
      normalMap: titaniumPbr.normalMap,
      roughnessMap: titaniumPbr.roughnessMap,
      metalness: 0.78,
      roughness: 0.28,
    },
    'cold',
  );

  const cncCabinetMat = registerMat(
    {
      color: 0x3b404c,
      map: obsidianPbr.map,
      normalMap: obsidianPbr.normalMap,
      roughnessMap: obsidianPbr.roughnessMap,
      metalness: 0.72,
      roughness: 0.32,
    },
    'cold',
  );

  const brushedAlumMat = registerMat(
    {
      color: 0xdce4ee,
      map: titaniumPbr.map,
      normalMap: titaniumPbr.normalMap,
      roughnessMap: titaniumPbr.roughnessMap,
      metalnessMap: titaniumPbr.metalnessMap,
      metalness: 0.9,
      roughness: 0.22,
    },
    'conveyor',
  );

  const safetyAmberMat = registerMat(
    {
      color: 0xff8c08,
      map: kukaAmberPbr.map,
      normalMap: kukaAmberPbr.normalMap,
      roughnessMap: kukaAmberPbr.roughnessMap,
      metalnessMap: kukaAmberPbr.metalnessMap,
      emissive: 0x3a1800,
      emissiveIntensity: 0.22,
      metalness: 0.32,
      roughness: 0.28,
    },
    'warm-servo',
  );

  const robotServoMat = registerMat(
    {
      color: 0x262a33,
      map: carbonPbr.map,
      normalMap: carbonPbr.normalMap,
      roughnessMap: carbonPbr.roughnessMap,
      metalness: 0.62,
      roughness: 0.3,
    },
    'warm-servo',
  );

  const cableHoseMat = registerMat(
    {
      color: 0x181a20,
      roughnessMap: carbonPbr.roughnessMap,
      metalness: 0.18,
      roughness: 0.68,
    },
    'cold',
  );

  const bearingCollarMat = registerMat(
    {
      color: 0x38bdf8,
      emissive: 0x0ea5e9,
      emissiveIntensity: 0.85,
      metalness: 0.5,
      roughness: 0.2,
    },
    'bearing-joint',
  );

  const spindleCoreMat = registerMat(
    {
      color: 0xaeb7c4,
      map: titaniumPbr.map,
      normalMap: titaniumPbr.normalMap,
      emissive: 0x291304,
      emissiveIntensity: 0.3,
      metalness: 0.88,
      roughness: 0.18,
    },
    'spindle-core',
  );

  const weldTipMat = registerMat(
    {
      color: 0xf4f7fb,
      emissive: 0x38bdf8,
      emissiveIntensity: 0.62,
      metalness: 0.9,
      roughness: 0.15,
    },
    'weld-tip',
  );

  const agvBodyMat = registerMat(
    {
      color: 0xf59e0b,
      map: kukaAmberPbr.map,
      normalMap: kukaAmberPbr.normalMap,
      roughnessMap: kukaAmberPbr.roughnessMap,
      metalness: 0.35,
      roughness: 0.28,
    },
    'agv',
  );

  const agvChassisMat = registerMat(
    {
      color: 0x23262e,
      map: carbonPbr.map,
      normalMap: carbonPbr.normalMap,
      roughnessMap: carbonPbr.roughnessMap,
      metalness: 0.58,
      roughness: 0.38,
    },
    'agv',
  );

  const pusherRedMat = registerMat(
    {
      color: 0xdc2626,
      emissive: 0x450a0a,
      emissiveIntensity: 0.24,
      metalness: 0.44,
      roughness: 0.28,
    },
    'conveyor',
  );

  const concreteWallMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x5c6270,
      map: concretePbr.map,
      normalMap: concretePbr.normalMap,
      roughnessMap: concretePbr.roughnessMap,
      metalness: 0.08,
      roughness: 0.78,
    }),
  );
  concreteWallMat.normalScale.set(0.24, 0.24);

  const bronzeFlangeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xd9a15b,
      map: bronzePbr.map,
      normalMap: bronzePbr.normalMap,
      roughnessMap: bronzePbr.roughnessMap,
      metalnessMap: bronzePbr.metalnessMap,
      metalness: 0.88,
      roughness: 0.26,
    }),
  );
  bronzeFlangeMat.normalScale.set(0.22, 0.22);

  const palletWoodMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x8b6239,
      roughness: 0.85,
      metalness: 0.04,
    }),
  );

  // 6 Custom GLSL Shaders (100% live in Hero Arrival!)
  const plasmaWeldMat = registry.track(
    createPlasmaSparkArcMaterial({
      coreColorHex: '#fffbeb',
      coronaColorHex: '#38bdf8',
      moltenColorHex: '#ff7b1c',
      intensity: 1.25,
    }),
  );

  const cncPlasmaConeMat = registry.track(
    createPlasmaSparkArcMaterial({
      coreColorHex: '#fff7e6',
      coronaColorHex: '#60a5fa',
      moltenColorHex: '#f97316',
      intensity: 1.18,
    }),
  );

  const thermalShroudMat = registry.track(createBayThermalFieldMaterial('#f59e0b', 0.34));

  const opticalCurtainMat = registry.track(
    createBayLaserGridFloorMaterial('#10b981', '#ef4444', false, 0.78),
  );

  const agvLidarFanMat = registry.track(
    createBayLaserGridFloorMaterial('#38bdf8', '#f59e0b', true, 0.65),
  );

  const mezzanineParallaxMat = registry.track(
    createInteriorParallaxMaterial({
      gridCols: 6,
      gridRows: 1,
      roomDepth: 0.85,
      seed: 114,
      occupancyRatio: 0.88,
      mullionWidth: 0.04,
      transomWidth: 0.06,
      mullionColorHex: '#1f2228',
    }),
  );
  mezzanineParallaxMat.uniforms.uNightWarmth.value = 0.86;
  (mezzanineParallaxMat.uniforms.uHorizonColor.value as THREE.Color).set('#383430');
  (mezzanineParallaxMat.uniforms.uZenithColor.value as THREE.Color).set('#191b22');

  const cncCutawayMat = registry.track(
    createSectionCutawayMaterial({
      baseColorHex: '#3c424e',
      pocheColorHex: '#1c1f26',
      rimColorHex: '#f59e0b',
      rimWidth: 0.14,
      cutHeight: 6.0,
      cutEnabled: false,
    }),
  );

  const safetyBarrierMat = registry.track(
    createVolumetricFieldMaterial({
      mode: 'fresnel-barrier',
      primaryColorHex: '#f59e0b',
      accentColorHex: '#38bdf8',
      opacity: 0.24,
      additive: true,
    }),
  );

  return {
    pbrStacks,
    trackedMaterials,
    darkSteelMat,
    gunmetalMat,
    cncCabinetMat,
    brushedAlumMat,
    safetyAmberMat,
    robotServoMat,
    cableHoseMat,
    bearingCollarMat,
    spindleCoreMat,
    weldTipMat,
    agvBodyMat,
    agvChassisMat,
    pusherRedMat,
    concreteWallMat,
    bronzeFlangeMat,
    palletWoodMat,
    plasmaWeldMat,
    cncPlasmaConeMat,
    thermalShroudMat,
    opticalCurtainMat,
    agvLidarFanMat,
    mezzanineParallaxMat,
    cncCutawayMat,
    safetyBarrierMat,
  };
}

export interface FabBayCutawayVisibility {
  readonly showBackWall: boolean;
  readonly showLeftWall: boolean;
  readonly showRightWall: boolean;
  readonly showOverheadRig: boolean;
}

/**
 * Architectural one-way bay cutaway for the Aerospace Smart-Fab Bay enclosure:
 * Hides whichever concrete wall, mezzanine, side runway, or overhead bridge crane
 * sits between the camera and the central CNC/KR-60 cell so dragging 360° or
 * viewing Top CAD NEVER puts an opaque wall in front of the user, while keeping
 * all far-side walls solid and grounded.
 */
export function computeFabBayCutawayVisibility(
  camX: number,
  camY: number,
  camZ: number,
): FabBayCutawayVisibility {
  return {
    showBackWall: camZ > -2.4,
    showLeftWall: camX > -4.6,
    showRightWall: camX < 4.6,
    showOverheadRig: camY < 6.8 && camZ > -2.4,
  };
}

/**
 * Builds the Architectural Aerospace Smart-Fab Bay Enclosure:
 * - Board-formed concrete rear structural wall & steel side bays (zero floating void!)
 * - Elevated mezzanine SCADA control-room gallery (InteriorParallaxGLSL)
 * - Extruded I-beam columns with bolted baseplates (zero boxy primitives!)
 * - Overhead Warren bridge gantry crane with hoist trolley & 4000K high-bay LED luminaires
 * - Translucent polycarbonate safety glass enclosure & laser light-curtains
 * - Split into 4 cutaway wings (backWallGroup, leftWallGroup, rightWallGroup, overheadRigGroup)
 *   for effortless 360° wall-free camera orbiting!
 */
export function buildAerospaceFabBayEnclosure(
  mats: AeroForgeMaterialKit,
  bannerTex: THREE.CanvasTexture,
  registry: DisposableRegistry,
): {
  group: THREE.Group;
  volumetricShaftMat: THREE.ShaderMaterial;
  hoistTrolley: THREE.Group;
  cutawayWings: {
    backWallGroup: THREE.Group;
    leftWallGroup: THREE.Group;
    rightWallGroup: THREE.Group;
    overheadRigGroup: THREE.Group;
  };
} {
  const group = new THREE.Group();
  group.name = 'aeroforge-fab-enclosure';

  const backWallGroup = new THREE.Group();
  backWallGroup.name = 'bay-cutaway-back-wall';
  const leftWallGroup = new THREE.Group();
  leftWallGroup.name = 'bay-cutaway-left-wall';
  const rightWallGroup = new THREE.Group();
  rightWallGroup.name = 'bay-cutaway-right-wall';
  const overheadRigGroup = new THREE.Group();
  overheadRigGroup.name = 'bay-cutaway-overhead-rig';
  group.add(backWallGroup, leftWallGroup, rightWallGroup, overheadRigGroup);

  // 1. Rear Architectural Board-Formed Concrete Wall + Warm Dado Plinth
  const backWall = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(17.6, 5.8, 0.35)),
    mats.concreteWallMat,
  );
  backWall.position.set(0, 2.9, -4.35);
  backWall.receiveShadow = true;
  backWallGroup.add(backWall);

  // Rear dark anodized acoustic dado rail & safety amber stripe
  const backDado = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(17.5, 1.35, 0.12)),
    mats.darkSteelMat,
  );
  backDado.position.set(0, 0.675, -4.14);
  backDado.receiveShadow = true;
  backWallGroup.add(backDado);

  const amberDadoTrim = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(17.4, 0.08, 0.14)),
    mats.safetyAmberMat,
  );
  amberDadoTrim.position.set(0, 1.38, -4.14);
  backWallGroup.add(amberDadoTrim);

  // Side architectural bay enclosure walls (left & right framing wings)
  const sideWallGeo = registry.track(new THREE.BoxGeometry(0.32, 5.8, 12.6));
  const sideDadoGeo = registry.track(new THREE.BoxGeometry(0.14, 1.35, 12.4));
  for (const sx of [-7.6, 7.6]) {
    const targetWing = sx < 0 ? leftWallGroup : rightWallGroup;
    const sideWall = new THREE.Mesh(sideWallGeo, mats.concreteWallMat);
    sideWall.position.set(sx, 2.9, 1.8);
    sideWall.receiveShadow = true;
    targetWing.add(sideWall);

    const sideDado = new THREE.Mesh(sideDadoGeo, mats.darkSteelMat);
    sideDado.position.set(sx + (sx < 0 ? 0.16 : -0.16), 0.675, 1.8);
    targetWing.add(sideDado);
  }

  // 2. Elevated Mezzanine SCADA Engineering Control-Room Gallery (InteriorParallaxGLSL!)
  const mezzSill = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(11.6, 0.22, 0.44)),
    mats.gunmetalMat,
  );
  mezzSill.position.set(0, 3.05, -4.05);
  backWallGroup.add(mezzSill);

  const mezzGlass = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(11.2, 1.72)),
    mats.mezzanineParallaxMat,
  );
  mezzGlass.position.set(0, 4.02, -4.12);
  backWallGroup.add(mezzGlass);

  const mezzLintel = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(11.6, 0.2, 0.44)),
    mats.darkSteelMat,
  );
  mezzLintel.position.set(0, 4.96, -4.05);
  backWallGroup.add(mezzLintel);

  // 3. Extruded Steel I-Beam Structural Columns + Bolted Baseplates (Grouped by Cutaway Wing!)
  const iBeamShape = createIBeamShape(0.32, 0.34, 0.055, 0.06);
  const colGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(iBeamShape, {
        depth: 5.2,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 1,
      }),
      0.8,
    ),
  );
  colGeo.rotateX(-Math.PI / 2);

  const backColPositions: Array<[number, number]> = [
    [-6.6, -3.92],
    [-3.45, -3.92],
    [3.45, -3.92],
    [6.6, -3.92],
  ];
  const colInst = new THREE.InstancedMesh(colGeo, mats.darkSteelMat, backColPositions.length);
  colInst.castShadow = true;
  colInst.receiveShadow = true;

  const footGeo = registry.track(new THREE.CylinderGeometry(0.32, 0.38, 0.12, 8));
  const footInst = new THREE.InstancedMesh(footGeo, mats.gunmetalMat, backColPositions.length);
  footInst.receiveShadow = true;

  const dummy = new THREE.Object3D();
  backColPositions.forEach(([cx, cz], idx) => {
    dummy.position.set(cx, 0.06, cz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    colInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(cx, 0.06, cz);
    dummy.updateMatrix();
    footInst.setMatrixAt(idx, dummy.matrix);
  });
  colInst.instanceMatrix.needsUpdate = true;
  footInst.instanceMatrix.needsUpdate = true;
  backWallGroup.add(colInst, footInst);

  // Side I-Beam columns assigned to leftWallGroup & rightWallGroup so they cutaway seamlessly!
  for (const [cx, cz, wing] of [
    [-6.6, 1.4, leftWallGroup] as const,
    [6.6, 1.4, rightWallGroup] as const,
  ]) {
    const sideCol = new THREE.Mesh(colGeo, mats.darkSteelMat);
    sideCol.position.set(cx, 0.06, cz);
    sideCol.castShadow = true;
    sideCol.receiveShadow = true;
    const sideFoot = new THREE.Mesh(footGeo, mats.gunmetalMat);
    sideFoot.position.set(cx, 0.06, cz);
    sideFoot.receiveShadow = true;
    wing.add(sideCol, sideFoot);
  }

  // 4. Overhead Sculpted Bridge Gantry Crane + Warren Truss + Hoist Trolley
  const runwayLeft = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.28, 0.34, 9.6)),
    mats.darkSteelMat,
  );
  runwayLeft.position.set(-6.45, 4.75, 0.5);
  leftWallGroup.add(runwayLeft);

  const runwayRight = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.28, 0.34, 9.6)),
    mats.darkSteelMat,
  );
  runwayRight.position.set(6.45, 4.75, 0.5);
  rightWallGroup.add(runwayRight);

  // Twin KUKA safety-amber bridge crane box-girders
  for (const gz of [-2.45, -1.95]) {
    const girder = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(13.0, 0.34, 0.22)),
      mats.safetyAmberMat,
    );
    girder.position.set(0, 4.88, gz);
    girder.castShadow = true;
    overheadRigGroup.add(girder);
  }

  // Instanced Warren truss diagonal struts along rear header
  const strutGeo = registry.track(new THREE.BoxGeometry(0.065, 0.54, 0.065));
  const strutCount = 12;
  const strutInst = new THREE.InstancedMesh(strutGeo, mats.gunmetalMat, strutCount);
  for (let i = 0; i < strutCount; i += 1) {
    const tx = -5.5 + i * 1.0;
    dummy.position.set(tx, 4.95, -3.88);
    dummy.rotation.set(0, 0, i % 2 === 0 ? 0.44 : -0.44);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    strutInst.setMatrixAt(i, dummy.matrix);
  }
  strutInst.instanceMatrix.needsUpdate = true;
  backWallGroup.add(strutInst);

  // Sculpted overhead crane hoist trolley
  const hoistTrolley = new THREE.Group();
  hoistTrolley.position.set(-0.6, 4.72, -2.2);
  const trolleyBody = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.84, 0.26, 0.72)),
    mats.robotServoMat,
  );
  hoistTrolley.add(trolleyBody);
  const winchDrum = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.14, 0.14, 0.56, 16)),
    mats.bronzeFlangeMat,
  );
  winchDrum.rotation.z = Math.PI / 2;
  winchDrum.position.y = -0.14;
  hoistTrolley.add(winchDrum);
  overheadRigGroup.add(hoistTrolley);

  // 5. Overhead High-Bay 4000K Warm-Industrial LED Luminaire Bars + Soft Fresnel Volumetric Dust Shader
  const ledBarMat = registry.track(new THREE.MeshBasicMaterial({ color: 0xfff3dc }));
  const volumetricShaftMat = registry.track(
    new THREE.ShaderMaterial({
      uniforms: {
        uColor: { value: new THREE.Color(0xffe8c8) },
        uOpacity: { value: 0.11 },
        uTime: { value: 0.0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewDirW;
        varying vec3 vWorldPos;
        void main() {
          vUv = uv;
          vec4 worldPos = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vWorldPos = worldPos.xyz;
          mat3 normalMatW = mat3(modelMatrix * instanceMatrix);
          vNormalW = normalize(normalMatW * normal);
          vViewDirW = normalize(cameraPosition - worldPos.xyz);
          gl_Position = projectionMatrix * viewMatrix * worldPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uColor;
        uniform float uOpacity;
        uniform float uTime;
        varying vec2 vUv;
        varying vec3 vNormalW;
        varying vec3 vViewDirW;
        varying vec3 vWorldPos;
        void main() {
          float ndv = abs(dot(normalize(vNormalW), normalize(vViewDirW)));
          float radialSoft = pow(clamp(ndv, 0.0, 1.0), 2.55);
          float verticalFade = smoothstep(0.04, 0.46, vUv.y) * smoothstep(1.0, 0.85, vUv.y) * mix(0.28, 1.0, vUv.y);
          float dust = 0.86 + 0.14 * sin(vWorldPos.y * 5.4 - uTime * 0.85 + sin(vWorldPos.x * 3.1 + vWorldPos.z * 2.7));
          float alpha = uOpacity * radialSoft * verticalFade * dust;
          if (alpha < 0.0015) discard;
          gl_FragColor = vec4(uColor * alpha, alpha);
        }
      `,
      transparent: true,
      side: THREE.FrontSide,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  volumetricShaftMat.userData.tvtCustomShader = 'VolumetricDustShaftGLSL';
  const luminairePositions: Array<[number, number, number]> = [
    [-2.4, 4.65, -0.9],
    [0.2, 4.65, 0.2],
    [2.6, 4.65, 1.35],
    [0.0, 4.65, 3.6],
  ];
  const housingGeo = registry.track(new THREE.BoxGeometry(1.45, 0.1, 0.34));
  const emitterGeo = registry.track(new THREE.PlaneGeometry(1.36, 0.26));
  emitterGeo.rotateX(Math.PI / 2);
  const coneGeo = registry.track(new THREE.ConeGeometry(1.85, 4.15, 28, 1, true));

  const housingInst = new THREE.InstancedMesh(housingGeo, mats.darkSteelMat, luminairePositions.length);
  const emitterInst = new THREE.InstancedMesh(emitterGeo, ledBarMat, luminairePositions.length);
  const coneInst = new THREE.InstancedMesh(coneGeo, volumetricShaftMat, luminairePositions.length);

  luminairePositions.forEach(([lx, ly, lz], idx) => {
    dummy.position.set(lx, ly, lz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    housingInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lx, ly - 0.055, lz);
    dummy.updateMatrix();
    emitterInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(lx, ly - 2.15, lz);
    dummy.updateMatrix();
    coneInst.setMatrixAt(idx, dummy.matrix);
  });
  housingInst.instanceMatrix.needsUpdate = true;
  emitterInst.instanceMatrix.needsUpdate = true;
  coneInst.instanceMatrix.needsUpdate = true;
  overheadRigGroup.add(housingInst, emitterInst, coneInst);

  // 6. Overhead SCADA LED Telemetry Banner (+1.2 m elevated above CNC heatsink/shroud — Rule 13!)
  const bannerMat = registry.track(new THREE.MeshBasicMaterial({ map: bannerTex }));
  const bannerBoard = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(5.6, 0.86)),
    bannerMat,
  );
  bannerBoard.position.set(0.0, 3.58, -3.72);
  backWallGroup.add(bannerBoard);

  const bannerFrame = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(5.68, 0.92, 0.06)),
    mats.darkSteelMat,
  );
  bannerFrame.position.set(0.0, 3.58, -3.76);
  backWallGroup.add(bannerFrame);

  const hangerGeo = registry.track(new THREE.BoxGeometry(0.06, 0.98, 0.06));
  for (const hx of [-2.15, 2.15]) {
    const hanger = new THREE.Mesh(hangerGeo, mats.brushedAlumMat);
    hanger.position.set(hx, 4.46, -3.76);
    backWallGroup.add(hanger);
  }

  // 7. Translucent Polycarbonate Safety Enclosure Bollards + Volumetric Fresnel Light Curtain
  const bollardPositions: Array<[number, number]> = [
    [-2.85, -2.5],
    [1.95, -2.5],
    [1.95, 0.82],
    [-2.85, 0.82],
  ];
  const postGeo = registry.track(new THREE.CylinderGeometry(0.044, 0.056, 0.96, 14));
  const capGeo = registry.track(new THREE.CylinderGeometry(0.05, 0.05, 0.09, 14));
  const capMat = registry.track(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));

  const postInst = new THREE.InstancedMesh(postGeo, mats.safetyAmberMat, bollardPositions.length);
  postInst.castShadow = true;
  const capInst = new THREE.InstancedMesh(capGeo, capMat, bollardPositions.length);

  bollardPositions.forEach(([bx, bz], idx) => {
    dummy.position.set(bx, 0.48, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    postInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(bx, 1.0, bz);
    dummy.updateMatrix();
    capInst.setMatrixAt(idx, dummy.matrix);
  });
  postInst.instanceMatrix.needsUpdate = true;
  capInst.instanceMatrix.needsUpdate = true;
  group.add(postInst, capInst);

  // Volumetric Fresnel safety barrier planes framing right & left bay perimeter
  const rightBarrier = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(3.25, 0.82)),
    mats.safetyBarrierMat,
  );
  rightBarrier.rotation.y = Math.PI / 2;
  rightBarrier.position.set(1.95, 0.52, -0.84);
  group.add(rightBarrier);

  const leftBarrier = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(3.25, 0.82)),
    mats.safetyBarrierMat,
  );
  leftBarrier.rotation.y = Math.PI / 2;
  leftBarrier.position.set(-2.85, 0.52, -0.84);
  group.add(leftBarrier);

  return {
    group,
    volumetricShaftMat,
    hoistTrolley,
    cutawayWings: {
      backWallGroup,
      leftWallGroup,
      rightWallGroup,
      overheadRigGroup,
    },
  };
}

/**
 * Builds the Sculpted KR-60 6-Axis Cast-Aluminum & KUKA-Amber Robot with:
 * - LatheGeometry bolted pedestal & rotary turret
 * - Sculpted tapered chamfered twin-boom upper arm (ExtrudeGeometry)
 * - Harmonic-drive motor drums with cooling ribs & titanium collars
 * - Dual TubeGeometry corrugated dress-pack cable conduits
 * - Pneumatic parallel gripper + coaxial fiber-laser welding head firing PlasmaSparkArcGLSL!
 */
export function buildSculptedKr60Robot(
  mats: AeroForgeMaterialKit,
  registry: DisposableRegistry,
) {
  const d1 = ROBOT_GEOMETRY_MM.baseHeightD1 / 1000;
  const a1 = ROBOT_GEOMETRY_MM.shoulderOffsetA1 / 1000;
  const l2 = ROBOT_GEOMETRY_MM.upperArmL2 / 1000;
  const l3 = ROBOT_GEOMETRY_MM.forearmL3 / 1000;
  const l4 = ROBOT_GEOMETRY_MM.wristToolL4 / 1000;

  const robotRoot = new THREE.Group();
  robotRoot.scale.setScalar(FACTORY_LAYOUT.robotScale);

  // Sculpted LatheGeometry heavy cast-iron bolted pedestal
  const pedProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.54, 0.0),
    new THREE.Vector2(0.52, 0.08),
    new THREE.Vector2(0.42, 0.14),
    new THREE.Vector2(0.36, 0.30),
    new THREE.Vector2(0.33, 0.34),
    new THREE.Vector2(0.0, 0.34),
  ];
  const pedestalMesh = new THREE.Mesh(
    registry.track(normalizeBoxUvs(new THREE.LatheGeometry(pedProfile, 24), 1.4)),
    mats.darkSteelMat,
  );
  pedestalMesh.castShadow = true;
  pedestalMesh.receiveShadow = true;
  robotRoot.add(pedestalMesh);

  // Instanced M16 anchor bolts around pedestal flange
  const boltGeo = registry.track(new THREE.CylinderGeometry(0.022, 0.022, 0.045, 6));
  const boltInst = new THREE.InstancedMesh(boltGeo, mats.brushedAlumMat, 10);
  const dummy = new THREE.Object3D();
  for (let b = 0; b < 10; b += 1) {
    const ang = (b / 10) * Math.PI * 2;
    dummy.position.set(Math.cos(ang) * 0.45, 0.1, Math.sin(ang) * 0.45);
    dummy.rotation.set(0, ang, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    boltInst.setMatrixAt(b, dummy.matrix);
  }
  boltInst.instanceMatrix.needsUpdate = true;
  robotRoot.add(boltInst);

  // Floor kinematic reach ring
  const reachRing = new THREE.Mesh(
    registry.track(new THREE.RingGeometry(1.18, 1.24, 64)),
    registry.track(
      new THREE.MeshBasicMaterial({
        color: 0xf59e0b,
        transparent: true,
        opacity: 0.34,
        side: THREE.DoubleSide,
      }),
    ),
  );
  reachRing.rotation.x = -Math.PI / 2;
  reachRing.position.y = 0.015;
  robotRoot.add(reachRing);

  // J1 Turret Carousel (LatheGeometry sculpted cast housing)
  const j1Group = new THREE.Group();
  robotRoot.add(j1Group);

  const turretProfile = [
    new THREE.Vector2(0.0, 0.34),
    new THREE.Vector2(0.33, 0.34),
    new THREE.Vector2(0.35, 0.41),
    new THREE.Vector2(0.31, 0.50),
    new THREE.Vector2(0.26, 0.54),
    new THREE.Vector2(0.0, 0.54),
  ];
  const turretBody = new THREE.Mesh(
    registry.track(normalizeBoxUvs(new THREE.LatheGeometry(turretProfile, 24), 1.4)),
    mats.safetyAmberMat,
  );
  turretBody.castShadow = true;
  j1Group.add(turretBody);

  // Sculpted shoulder casting yoke
  const yokeShape = createRoundedRectShape(0.38, 0.26, 0.06);
  const yokeGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(yokeShape, {
        depth: 0.38,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.018,
        bevelSegments: 2,
      }),
      1.4,
    ),
  );
  yokeGeo.translate(0, 0, -0.19);
  const shoulderYoke = new THREE.Mesh(yokeGeo, mats.safetyAmberMat);
  shoulderYoke.position.set(a1 * 0.5, d1 - 0.02, 0);
  shoulderYoke.castShadow = true;
  j1Group.add(shoulderYoke);

  // J2 Harmonic-Drive Motor Drum + Machined Flange + Glowing Bearing Collar
  const j2MotorDrum = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.16, 0.16, 0.48, 24)),
    mats.robotServoMat,
  );
  j2MotorDrum.rotation.x = Math.PI / 2;
  j2MotorDrum.position.set(a1, d1, 0);
  j2MotorDrum.castShadow = true;
  j1Group.add(j2MotorDrum);

  const j2Flange = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.17, 0.17, 0.04, 24)),
    mats.bronzeFlangeMat,
  );
  j2Flange.rotation.x = Math.PI / 2;
  j2Flange.position.set(a1, d1, -0.24);
  j1Group.add(j2Flange);

  const j2BearingRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.162, 0.02, 12, 28)),
    mats.bearingCollarMat,
  );
  j2BearingRing.position.set(a1, d1, 0.24);
  j1Group.add(j2BearingRing);

  // J2 Upper Boom Group (Sculpted Tapered Twin-Boom Casting + Corrugated Dress-Pack Conduit)
  const j2Group = new THREE.Group();
  j2Group.position.set(a1, d1, 0);
  j1Group.add(j2Group);

  const boomGeo = registry.track(createTaperedBoomGeometry(l2, 0.22, 0.15, 0.075));
  const boomLeft = new THREE.Mesh(boomGeo, mats.safetyAmberMat);
  boomLeft.position.set(0, 0, 0.115);
  boomLeft.castShadow = true;
  j2Group.add(boomLeft);

  const boomRight = new THREE.Mesh(boomGeo, mats.safetyAmberMat);
  boomRight.position.set(0, 0, -0.115);
  boomRight.castShadow = true;
  j2Group.add(boomRight);

  const boomWeb = new THREE.Mesh(
    registry.track(createTaperedBoomGeometry(l2 * 0.84, 0.14, 0.1, 0.14)),
    mats.gunmetalMat,
  );
  boomWeb.position.set(-0.02, 0.05, 0);
  j2Group.add(boomWeb);

  // Pneumatic counterbalance cylinder along rear boom
  const pistonRod = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.04, 0.048, l2 * 0.62, 16)),
    mats.brushedAlumMat,
  );
  pistonRod.position.set(-0.16, l2 * 0.36, 0);
  j2Group.add(pistonRod);

  // Corrugated dress-pack cable conduit draping along upper boom
  const boomHoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.15, 0.06, 0.16),
    new THREE.Vector3(-0.24, l2 * 0.35, 0.2),
    new THREE.Vector3(-0.21, l2 * 0.72, 0.17),
    new THREE.Vector3(-0.1, l2 * 0.96, 0.13),
  ]);
  const boomHose = new THREE.Mesh(
    registry.track(new THREE.TubeGeometry(boomHoseCurve, 22, 0.028, 10, false)),
    mats.cableHoseMat,
  );
  j2Group.add(boomHose);

  // J3 Elbow Harmonic-Drive Drum
  const j3MotorDrum = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.135, 0.135, 0.42, 24)),
    mats.robotServoMat,
  );
  j3MotorDrum.rotation.x = Math.PI / 2;
  j3MotorDrum.position.set(0, l2, 0);
  j3MotorDrum.castShadow = true;
  j2Group.add(j3MotorDrum);

  const j3BearingRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.142, 0.019, 12, 28)),
    mats.bearingCollarMat,
  );
  j3BearingRing.position.set(0, l2, 0.21);
  j2Group.add(j3BearingRing);

  // J3 Forearm Group (Sculpted LatheGeometry tapered cast housing + counterweight)
  const j3Group = new THREE.Group();
  j3Group.position.set(0, l2, 0);
  j2Group.add(j3Group);

  const rearHousingProfile = [
    new THREE.Vector2(0.0, -0.18),
    new THREE.Vector2(0.11, -0.18),
    new THREE.Vector2(0.145, -0.1),
    new THREE.Vector2(0.14, 0.06),
    new THREE.Vector2(0.115, 0.12),
    new THREE.Vector2(0.0, 0.12),
  ];
  const forearmRear = new THREE.Mesh(
    registry.track(normalizeBoxUvs(new THREE.LatheGeometry(rearHousingProfile, 20), 1.5)),
    mats.robotServoMat,
  );
  forearmRear.castShadow = true;
  j3Group.add(forearmRear);

  const forearmProfile = [
    new THREE.Vector2(0.118, 0.04),
    new THREE.Vector2(0.105, l3 * 0.35),
    new THREE.Vector2(0.088, l3 * 0.72),
    new THREE.Vector2(0.078, l3),
  ];
  const forearmTube = new THREE.Mesh(
    registry.track(normalizeBoxUvs(new THREE.LatheGeometry(forearmProfile, 22), 1.5)),
    mats.safetyAmberMat,
  );
  forearmTube.castShadow = true;
  j3Group.add(forearmTube);

  const forearmHoseCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.13, 0.04, 0.07),
    new THREE.Vector3(-0.19, l3 * 0.42, 0.11),
    new THREE.Vector3(-0.12, l3 * 0.85, 0.07),
  ]);
  const forearmHose = new THREE.Mesh(
    registry.track(new THREE.TubeGeometry(forearmHoseCurve, 18, 0.023, 10, false)),
    mats.cableHoseMat,
  );
  j3Group.add(forearmHose);

  // J4 Wrist Pitch + J5 Wrist Roll + Optical Fiber Laser Welding Head
  const j4Group = new THREE.Group();
  j4Group.position.set(0, l3, 0);
  j3Group.add(j4Group);

  const wristDrum = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.088, 0.088, 0.24, 20)),
    mats.robotServoMat,
  );
  wristDrum.rotation.x = Math.PI / 2;
  j4Group.add(wristDrum);

  const wristNeck = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.066, 0.078, l4 * 0.52, 18)),
    mats.gunmetalMat,
  );
  wristNeck.position.y = l4 * 0.26;
  j4Group.add(wristNeck);

  const j5Group = new THREE.Group();
  j5Group.position.set(0, l4 * 0.52, 0);
  j4Group.add(j5Group);

  const flangePlate = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.095, 0.078, 0.048, 22)),
    mats.bronzeFlangeMat,
  );
  j5Group.add(flangePlate);

  // Sculpted Pneumatic 2-Jaw Parallel Gripper Fingers
  const jawGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(createRoundedRectShape(0.028, 0.135, 0.008), {
        depth: 0.042,
        bevelEnabled: true,
        bevelThickness: 0.005,
        bevelSize: 0.004,
        bevelSegments: 1,
      }),
      2.0,
    ),
  );
  jawGeo.translate(0, 0.075, -0.021);
  const fingerLeft = new THREE.Mesh(jawGeo, mats.brushedAlumMat);
  fingerLeft.position.set(-0.048, 0, 0);
  j5Group.add(fingerLeft);

  const fingerRight = new THREE.Mesh(jawGeo, mats.brushedAlumMat);
  fingerRight.position.set(0.048, 0, 0);
  j5Group.add(fingerRight);

  // Coaxial optical fiber laser welding nozzle
  const torchNozzle = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.015, 0.036, l4 * 0.5, 18)),
    mats.weldTipMat,
  );
  torchNozzle.position.y = l4 * 0.25;
  j5Group.add(torchNozzle);

  // PlasmaSparkArcGLSL molten laser-welding plasma cone attached to KR-60 coaxial torch!
  const weldArcGroup = new THREE.Group();
  weldArcGroup.position.y = l4 * 0.56;
  j5Group.add(weldArcGroup);

  const plasmaConeGeo = registry.track(new THREE.ConeGeometry(0.11, 0.28, 22, 8, true));
  plasmaConeGeo.rotateX(Math.PI);
  const weldPlasmaCone = new THREE.Mesh(plasmaConeGeo, mats.plasmaWeldMat);
  weldPlasmaCone.position.y = 0.08;
  weldArcGroup.add(weldPlasmaCone);

  const weldCore = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.055, 16, 16)),
    mats.plasmaWeldMat,
  );
  weldArcGroup.add(weldCore);
  weldArcGroup.visible = false;

  return {
    robotRoot,
    j1Group,
    j2Group,
    j3Group,
    j4Group,
    j5Group,
    fingerLeft,
    fingerRight,
    weldArcGroup,
    weldCore,
  };
}

/**
 * Builds a Sculpted Aerospace Turbine Bracket Workpiece Pair (Raw Extruded Billet vs
 * Gleaming Chamfered Titanium Bracket with weight-relief pockets & lathe turbine boss).
 */
export function createSculptedWorkpiecePair(
  rawMat: THREE.MeshStandardMaterial,
  machinedMat: THREE.MeshStandardMaterial,
  _pocketMat: THREE.MeshStandardMaterial,
  crackMat: THREE.MeshBasicMaterial,
  registry: DisposableRegistry,
) {
  const root = new THREE.Group();

  // State A: Chamfered extruded aluminum-titanium raw billet block
  const rawGroup = new THREE.Group();
  const rawShape = createRoundedRectShape(0.32, 0.24, 0.03);
  const rawGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(rawShape, {
        depth: 0.11,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.01,
        bevelSegments: 2,
      }),
      2.2,
    ),
  );
  rawGeo.rotateX(-Math.PI / 2);
  const rawBlock = new THREE.Mesh(rawGeo, rawMat);
  rawBlock.position.y = 0.012;
  rawBlock.castShadow = true;
  rawGroup.add(rawBlock);
  root.add(rawGroup);

  // State B: Sculpted precision-milled aerospace turbine bracket
  const machinedGroup = new THREE.Group();
  const flangeShape = createRoundedRectShape(0.34, 0.26, 0.045);
  const flangeGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(flangeShape, {
        depth: 0.048,
        bevelEnabled: true,
        bevelThickness: 0.008,
        bevelSize: 0.008,
        bevelSegments: 2,
      }),
      2.5,
    ),
  );
  flangeGeo.rotateX(-Math.PI / 2);
  const baseFlange = new THREE.Mesh(flangeGeo, machinedMat);
  baseFlange.position.y = 0.008;
  baseFlange.castShadow = true;
  machinedGroup.add(baseFlange);

  // Lathe-turned central aerospace turbine collar boss
  const bossProfile = [
    new THREE.Vector2(0.03, 0.05),
    new THREE.Vector2(0.068, 0.05),
    new THREE.Vector2(0.058, 0.095),
    new THREE.Vector2(0.05, 0.118),
    new THREE.Vector2(0.03, 0.118),
  ];
  const hubBoss = new THREE.Mesh(
    registry.track(normalizeBoxUvs(new THREE.LatheGeometry(bossProfile, 20), 3.0)),
    machinedMat,
  );
  hubBoss.castShadow = true;
  machinedGroup.add(hubBoss);

  // Micro-crack visual defect indicator (visible only on defective parts)
  const crackMarker = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.16, 0.022, 0.028)),
    crackMat,
  );
  crackMarker.position.set(0.05, 0.12, 0.04);
  crackMarker.rotation.y = 0.45;
  crackMarker.visible = false;
  machinedGroup.add(crackMarker);

  machinedGroup.visible = false;
  root.add(machinedGroup);

  return { root, rawGroup, machinedGroup, crackMarker };
}

/**
 * Builds a Sculpted Chamfered Autonomous Forklift AGV with Forged-Carbon / KUKA-Amber Body,
 * 360-deg Rotating LiDAR Scanner Turret, and BayLaserGridFloorGLSL Sweeping Floor Safety Fan!
 */
export function buildSculptedAgvForklift(
  accentHex: number,
  machineId: InspectableMachineId,
  mats: AeroForgeMaterialKit,
  contactTex: THREE.CanvasTexture,
  registry: DisposableRegistry,
) {
  const agv = new THREE.Group();

  // Soft floor contact-shadow disc (Rule 4)
  const shadowDisc = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(1.55, 1.1)),
    registry.track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.72,
        depthWrite: false,
      }),
    ),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.set(0.08, 0.01, 0);
  agv.add(shadowDisc);

  // Sculpted chamfered forged-carbon lower bumper chassis (ExtrudeGeometry)
  const chassisGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(createRoundedRectShape(1.1, 0.7, 0.14), {
        depth: 0.28,
        bevelEnabled: true,
        bevelThickness: 0.024,
        bevelSize: 0.022,
        bevelSegments: 2,
      }),
      1.6,
    ),
  );
  chassisGeo.rotateX(-Math.PI / 2);
  const chassis = new THREE.Mesh(chassisGeo, mats.agvChassisMat);
  chassis.position.set(0, 0.11, 0);
  chassis.castShadow = true;
  agv.add(chassis);

  // Sculpted KUKA safety-amber aerodynamic upper cowling
  const hoodGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(createRoundedRectShape(0.76, 0.62, 0.12), {
        depth: 0.28,
        bevelEnabled: true,
        bevelThickness: 0.028,
        bevelSize: 0.024,
        bevelSegments: 2,
      }),
      1.6,
    ),
  );
  hoodGeo.rotateX(-Math.PI / 2);
  const hood = new THREE.Mesh(hoodGeo, mats.agvBodyMat);
  hood.position.set(-0.14, 0.39, 0);
  hood.castShadow = true;
  agv.add(hood);

  // Identification LED side accent strips + twin steel masts + forged forks (Instanced!)
  const dummy = new THREE.Object3D();
  const accentMat = registry.track(new THREE.MeshBasicMaterial({ color: accentHex }));
  const stripInst = new THREE.InstancedMesh(
    registry.track(new THREE.BoxGeometry(0.68, 0.04, 0.018)),
    accentMat,
    2,
  );
  [-0.355, 0.355].forEach((sz, idx) => {
    dummy.position.set(-0.12, 0.34, sz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    stripInst.setMatrixAt(idx, dummy.matrix);
  });
  stripInst.instanceMatrix.needsUpdate = true;
  agv.add(stripInst);

  const mastInst = new THREE.InstancedMesh(
    registry.track(new THREE.BoxGeometry(0.065, 1.04, 0.065)),
    mats.darkSteelMat,
    2,
  );
  mastInst.castShadow = true;
  [-0.22, 0.22].forEach((mz, idx) => {
    dummy.position.set(0.44, 0.62, mz);
    dummy.updateMatrix();
    mastInst.setMatrixAt(idx, dummy.matrix);
  });
  mastInst.instanceMatrix.needsUpdate = true;
  agv.add(mastInst);

  const forkInst = new THREE.InstancedMesh(
    registry.track(new THREE.BoxGeometry(0.58, 0.036, 0.08)),
    mats.brushedAlumMat,
    2,
  );
  [-0.16, 0.16].forEach((fz, idx) => {
    dummy.position.set(0.76, 0.14, fz);
    dummy.updateMatrix();
    forkInst.setMatrixAt(idx, dummy.matrix);
  });
  forkInst.instanceMatrix.needsUpdate = true;
  agv.add(forkInst);

  // Chamfered aluminum aerospace billet tote on forks
  const crateGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(createRoundedRectShape(0.46, 0.48, 0.04), {
        depth: 0.3,
        bevelEnabled: true,
        bevelThickness: 0.015,
        bevelSize: 0.015,
        bevelSegments: 1,
      }),
      1.8,
    ),
  );
  crateGeo.rotateX(-Math.PI / 2);
  const crate = new THREE.Mesh(crateGeo, mats.brushedAlumMat);
  crate.position.set(0.76, 0.17, 0);
  crate.castShadow = true;
  agv.add(crate);

  // Roof 360-deg LiDAR Scanner Dome + Rotating Ring + Amber Strobe
  const lidar = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.115, 0.135, 0.14, 20)),
    mats.darkSteelMat,
  );
  lidar.position.set(-0.12, 0.76, 0);
  agv.add(lidar);

  const lidarRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.128, 0.016, 10, 28)),
    accentMat,
  );
  lidarRing.rotation.x = Math.PI / 2;
  lidarRing.position.set(-0.12, 0.78, 0);
  agv.add(lidarRing);

  const strobeMat = registry.track(new THREE.MeshBasicMaterial({ color: 0xf59e0b }));
  const strobe = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.065, 14, 14)),
    strobeMat,
  );
  strobe.position.set(-0.12, 0.89, 0);
  agv.add(strobe);

  // Glowing floor safety LiDAR fan (BayLaserGridFloorGLSL:lidar!)
  const lidarFan = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(1.55, 1.55)),
    mats.agvLidarFanMat,
  );
  lidarFan.rotation.x = -Math.PI / 2;
  lidarFan.position.set(0.92, 0.022, 0);
  agv.add(lidarFan);

  // 4 Sculpted Industrial Rubber Wheels grounded cleanly at y = 0.11 (radius 0.11 -> flush with y = 0!)
  const wheelGeo = registry.track(new THREE.CylinderGeometry(0.11, 0.11, 0.095, 18));
  wheelGeo.rotateX(Math.PI / 2);
  const wheelMat = registry.track(
    new THREE.MeshStandardMaterial({ color: 0x101216, roughness: 0.88, metalness: 0.08 }),
  );
  const wheelPositions: Array<[number, number]> = [
    [-0.34, 0.36],
    [0.32, 0.36],
    [-0.34, -0.36],
    [0.32, -0.36],
  ];
  const wheelInst = new THREE.InstancedMesh(wheelGeo, wheelMat, wheelPositions.length);
  wheelPositions.forEach(([wx, wz], idx) => {
    dummy.position.set(wx, 0.11, wz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    wheelInst.setMatrixAt(idx, dummy.matrix);
  });
  wheelInst.instanceMatrix.needsUpdate = true;
  agv.add(wheelInst);

  agv.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.userData.machineId = machineId;
    }
  });

  return { agv, strobeMat, lidarRing };
}

/**
 * Builds the Sculpted 5-Axis CNC Machining Center with:
 * - SectionCutawayGLSL outer acoustic shroud (slices cleanly in Thermal / Cutaway mode!)
 * - BayThermalFieldGLSL polycarbonate viewing windows
 * - Instanced roof thermal heat-exchanger fins + 3-tier Andon tower
 * - Lathe-sculpted 5-axis rotary trunnion & harmonic chuck jaws
 * - Plunging Z-axis spindle quill + PlasmaSparkArcGLSL molten cutting cone (always live!)
 */
export function buildSculptedCncCenter(
  mats: AeroForgeMaterialKit,
  contactTex: THREE.CanvasTexture,
  registry: DisposableRegistry,
) {
  const cncRoot = new THREE.Group();
  cncRoot.name = 'aeroforge-cnc-5axis';

  // Grounding contact shadow beneath CNC footprint (Rule 4)
  const shadowDisc = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(3.4, 2.8)),
    registry.track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    ),
  );
  shadowDisc.rotation.x = -Math.PI / 2;
  shadowDisc.position.set(
    FACTORY_LAYOUT.cncHousingPos.x,
    0.008,
    FACTORY_LAYOUT.cncHousingPos.z,
  );
  cncRoot.add(shadowDisc);

  const cncCabinet = new THREE.Group();
  cncCabinet.position.set(
    FACTORY_LAYOUT.cncHousingPos.x,
    0,
    FACTORY_LAYOUT.cncHousingPos.z,
  );
  cncCabinet.rotation.y = 0.56;
  cncRoot.add(cncCabinet);

  // Heavy lower structural plinth (stays solid during top cutaway)
  const plinthShape = createRoundedRectShape(2.12, 1.62, 0.1);
  const plinthGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(plinthShape, {
        depth: 0.74,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2,
      }),
      1.1,
    ),
  );
  plinthGeo.rotateX(-Math.PI / 2);
  const cncBasePlinth = new THREE.Mesh(plinthGeo, mats.darkSteelMat);
  cncBasePlinth.position.set(0, 0.02, -0.04);
  cncBasePlinth.castShadow = true;
  cncBasePlinth.receiveShadow = true;
  cncCabinet.add(cncBasePlinth);

  // Upper cutaway-capable sculpted CNC acoustic housing (SectionCutawayGLSL!)
  const backWallGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(createRoundedRectShape(2.14, 1.56, 0.08), {
        depth: 0.62,
        bevelEnabled: true,
        bevelThickness: 0.02,
        bevelSize: 0.02,
        bevelSegments: 2,
      }),
      1.1,
    ),
  );
  backWallGeo.translate(0, 0, -0.31);
  const cncBackWall = new THREE.Mesh(backWallGeo, mats.cncCutawayMat);
  cncBackWall.position.set(0, 1.52, -0.52);
  cncBackWall.castShadow = true;
  cncBackWall.receiveShadow = true;
  cncCabinet.add(cncBackWall);

  const sideWallGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(createRoundedRectShape(0.36, 1.56, 0.05), {
        depth: 1.52,
        bevelEnabled: true,
        bevelThickness: 0.018,
        bevelSize: 0.018,
        bevelSegments: 2,
      }),
      1.1,
    ),
  );
  sideWallGeo.translate(0, 0, -0.76);
  for (const sx of [-0.9, 0.9]) {
    const sideWall = new THREE.Mesh(sideWallGeo, mats.cncCutawayMat);
    sideWall.position.set(sx, 1.52, -0.05);
    sideWall.castShadow = true;
    cncCabinet.add(sideWall);
  }

  // Chamfered cutaway roof hood
  const roofGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(createRoundedRectShape(2.18, 1.68, 0.1), {
        depth: 0.28,
        bevelEnabled: true,
        bevelThickness: 0.024,
        bevelSize: 0.024,
        bevelSegments: 2,
      }),
      1.1,
    ),
  );
  roofGeo.rotateX(-Math.PI / 2);
  const cncRoof = new THREE.Mesh(roofGeo, mats.cncCutawayMat);
  cncRoof.position.set(0, 2.04, -0.02);
  cncRoof.castShadow = true;
  cncCabinet.add(cncRoof);

  // Roof accessories grouped so SectionCutawayGLSL hides them cleanly when slicing the CNC roof!
  const roofAccessoryGroup = new THREE.Group();
  cncCabinet.add(roofAccessoryGroup);

  // KUKA Safety-Amber CNC accent fascia & warm interior LED workbar
  const cncHeaderLed = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.36, 0.06, 0.14)),
    registry.track(new THREE.MeshBasicMaterial({ color: 0xfff3dc })),
  );
  cncHeaderLed.position.set(0, 1.94, 0.45);
  roofAccessoryGroup.add(cncHeaderLed);

  const cncAccentFrame = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.48, 0.08, 0.08)),
    mats.safetyAmberMat,
  );
  cncAccentFrame.position.set(0, 2.04, 0.78);
  roofAccessoryGroup.add(cncAccentFrame);

  // Side Polycarbonate Inspection Windows using BayThermalFieldGLSL!
  const glassGeo = registry.track(new THREE.PlaneGeometry(0.64, 1.12));
  for (const sx of [-0.71, 0.71]) {
    const win = new THREE.Mesh(glassGeo, mats.thermalShroudMat);
    win.rotation.y = Math.PI / 2;
    win.position.set(sx, 1.38, 0.46);
    cncCabinet.add(win);
  }

  // Side SCADA CNC Operator Console HMI screen
  const hmiChassis = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.12, 0.5, 0.6)),
    mats.robotServoMat,
  );
  hmiChassis.position.set(1.12, 1.48, 0.32);
  cncCabinet.add(hmiChassis);

  const hmiScreen = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(0.5, 0.38)),
    registry.track(new THREE.MeshBasicMaterial({ color: 0xf59e0b })),
  );
  hmiScreen.rotation.y = Math.PI / 2;
  hmiScreen.position.set(1.185, 1.48, 0.32);
  cncCabinet.add(hmiScreen);

  // Instanced Roof Ribbed Thermal Heat-Exchanger Manifold (1 draw call for 11 fins!)
  const exhaustBase = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.36, 0.2, 0.96)),
    mats.spindleCoreMat,
  );
  exhaustBase.position.set(0, 2.42, -0.14);
  exhaustBase.castShadow = true;
  roofAccessoryGroup.add(exhaustBase);

  const finGeo = registry.track(new THREE.BoxGeometry(0.045, 0.18, 0.88));
  const finCount = 11;
  const finInst = new THREE.InstancedMesh(finGeo, mats.spindleCoreMat, finCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < finCount; i += 1) {
    const fx = -0.6 + i * 0.12;
    dummy.position.set(fx, 2.6, -0.14);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    finInst.setMatrixAt(i, dummy.matrix);
  }
  finInst.instanceMatrix.needsUpdate = true;
  roofAccessoryGroup.add(finInst);

  // 3-Tier Vertical Industrial Andon Tower on CNC Roof
  const andonPole = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.025, 0.032, 0.52, 12)),
    mats.darkSteelMat,
  );
  andonPole.position.set(0.84, 2.58, 0.54);
  roofAccessoryGroup.add(andonPole);

  const andonGreenMat = registry.track(new THREE.MeshBasicMaterial({ color: 0x10b981 }));
  const andonAmberMat = registry.track(new THREE.MeshBasicMaterial({ color: 0x3b2004 }));
  const andonRedMat = registry.track(new THREE.MeshBasicMaterial({ color: 0x3f0a0a }));
  const lensGeo = registry.track(new THREE.CylinderGeometry(0.068, 0.068, 0.12, 16));

  const andonGreen = new THREE.Mesh(lensGeo, andonGreenMat);
  andonGreen.position.set(0.84, 2.88, 0.54);
  roofAccessoryGroup.add(andonGreen);

  const andonAmber = new THREE.Mesh(lensGeo, andonAmberMat);
  andonAmber.position.set(0.84, 3.01, 0.54);
  roofAccessoryGroup.add(andonAmber);

  const andonRed = new THREE.Mesh(lensGeo, andonRedMat);
  andonRed.position.set(0.84, 3.14, 0.54);
  roofAccessoryGroup.add(andonRed);

  // Exact World-Space Lathe-Sculpted 5-Axis Rotary Trunnion & Plunging Spindle Quill
  const cncChuckBase = new THREE.Group();
  cncChuckBase.position.set(
    FACTORY_LAYOUT.cncChuckPos.x,
    0,
    FACTORY_LAYOUT.cncChuckPos.z,
  );
  cncRoot.add(cncChuckBase);

  const trunnionProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.46, 0.0),
    new THREE.Vector2(0.44, 0.14),
    new THREE.Vector2(0.38, 0.28),
    new THREE.Vector2(0.36, 0.72),
    new THREE.Vector2(0.4, 0.78),
    new THREE.Vector2(0.0, 0.78),
  ];
  const chuckPedestal = new THREE.Mesh(
    registry.track(normalizeBoxUvs(new THREE.LatheGeometry(trunnionProfile, 26), 1.6)),
    mats.darkSteelMat,
  );
  chuckPedestal.castShadow = true;
  cncChuckBase.add(chuckPedestal);

  const rotaryTable = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.34, 0.36, 0.12, 28)),
    mats.brushedAlumMat,
  );
  rotaryTable.position.y = 0.84;
  cncChuckBase.add(rotaryTable);

  const chuckGearRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.35, 0.022, 12, 32)),
    mats.bronzeFlangeMat,
  );
  chuckGearRing.rotation.x = Math.PI / 2;
  chuckGearRing.position.y = 0.82;
  cncChuckBase.add(chuckGearRing);

  // 3 Sculpted Hydraulic Chuck Jaws (Instanced!)
  const jawGeo = registry.track(new THREE.BoxGeometry(0.1, 0.085, 0.065));
  const jawInst = new THREE.InstancedMesh(jawGeo, mats.safetyAmberMat, 3);
  for (let j = 0; j < 3; j += 1) {
    const ang = (j / 3) * Math.PI * 2;
    dummy.position.set(Math.cos(ang) * 0.22, 0.94, Math.sin(ang) * 0.22);
    dummy.rotation.set(0, -ang, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    jawInst.setMatrixAt(j, dummy.matrix);
  }
  jawInst.instanceMatrix.needsUpdate = true;
  cncChuckBase.add(jawInst);

  // 5-Axis Sculpted Titanium Blisk / Centrifugal Impeller Cutaway (Hero centerpiece inside CNC Cutaway!)
  const impellerGroup = new THREE.Group();
  impellerGroup.position.set(0, 0.91, 0);
  cncChuckBase.add(impellerGroup);

  const impHubProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.21, 0.0),
    new THREE.Vector2(0.19, 0.045),
    new THREE.Vector2(0.125, 0.12),
    new THREE.Vector2(0.072, 0.22),
    new THREE.Vector2(0.036, 0.26),
    new THREE.Vector2(0.0, 0.26),
  ];
  const impellerHub = new THREE.Mesh(
    registry.track(normalizeBoxUvs(new THREE.LatheGeometry(impHubProfile, 24), 2.8)),
    mats.brushedAlumMat,
  );
  impellerHub.castShadow = true;
  impellerGroup.add(impellerHub);

  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0.045, 0.02);
  bladeShape.quadraticCurveTo(0.145, 0.03, 0.205, 0.055);
  bladeShape.lineTo(0.185, 0.165);
  bladeShape.quadraticCurveTo(0.115, 0.195, 0.052, 0.225);
  bladeShape.closePath();
  const bladeGeo = registry.track(
    normalizeBoxUvs(
      new THREE.ExtrudeGeometry(bladeShape, {
        depth: 0.012,
        bevelEnabled: true,
        bevelThickness: 0.003,
        bevelSize: 0.003,
        bevelSegments: 1,
      }),
      3.2,
    ),
  );
  bladeGeo.translate(0, 0, -0.006);
  const bladeCount = 12;
  const bladeInst = new THREE.InstancedMesh(bladeGeo, mats.brushedAlumMat, bladeCount);
  for (let b = 0; b < bladeCount; b += 1) {
    const theta = (b / bladeCount) * Math.PI * 2;
    dummy.position.set(0, 0.01, 0);
    dummy.rotation.set(0.28, theta, 0.16);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bladeInst.setMatrixAt(b, dummy.matrix);
  }
  bladeInst.instanceMatrix.needsUpdate = true;
  impellerGroup.add(bladeInst);

  const impellerCutMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.88,
    }),
  );
  const impellerCutRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.188, 0.011, 10, 32)),
    impellerCutMat,
  );
  impellerCutRing.rotation.x = Math.PI / 2;
  impellerCutRing.position.y = 0.145;
  impellerGroup.add(impellerCutRing);

  // Plunging Z-Axis High-Speed Spindle Quill
  const spindleHeadGroup = new THREE.Group();
  spindleHeadGroup.position.set(0, 1.68, 0);
  cncChuckBase.add(spindleHeadGroup);

  const spindleCarriage = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.19, 0.21, 0.38, 22)),
    mats.robotServoMat,
  );
  spindleCarriage.position.y = 0.24;
  spindleHeadGroup.add(spindleCarriage);

  const spindleBearingRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.155, 0.024, 14, 28)),
    mats.bearingCollarMat,
  );
  spindleBearingRing.rotation.x = Math.PI / 2;
  spindleBearingRing.position.y = 0.05;
  spindleHeadGroup.add(spindleBearingRing);

  const spindleRotor = new THREE.Group();
  const quillProfile = [
    new THREE.Vector2(0.0, 0.05),
    new THREE.Vector2(0.12, 0.05),
    new THREE.Vector2(0.11, -0.08),
    new THREE.Vector2(0.082, -0.22),
    new THREE.Vector2(0.032, -0.26),
    new THREE.Vector2(0.024, -0.44),
    new THREE.Vector2(0.0, -0.44),
  ];
  const spindleShaft = new THREE.Mesh(
    registry.track(normalizeBoxUvs(new THREE.LatheGeometry(quillProfile, 22), 2.0)),
    mats.spindleCoreMat,
  );
  spindleRotor.add(spindleShaft);
  spindleHeadGroup.add(spindleRotor);

  // PlasmaSparkArcGLSL Incandescent Cutting Arc Cone right at the CNC chuck contact zone!
  const cncFlashGroup = new THREE.Group();
  cncFlashGroup.position.set(
    FACTORY_LAYOUT.cncChuckPos.x,
    FACTORY_LAYOUT.cncChuckPos.y + 0.14,
    FACTORY_LAYOUT.cncChuckPos.z,
  );
  const flashConeGeo = registry.track(new THREE.ConeGeometry(0.2, 0.34, 24, 8, true));
  const cncFlashCone = new THREE.Mesh(flashConeGeo, mats.cncPlasmaConeMat);
  cncFlashCone.position.y = 0.1;
  cncFlashGroup.add(cncFlashCone);

  const cncFlashCore = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.09, 16, 16)),
    mats.cncPlasmaConeMat,
  );
  cncFlashGroup.add(cncFlashCore);
  cncRoot.add(cncFlashGroup);

  cncRoot.traverse((child) => {
    if (child instanceof THREE.Mesh) {
      child.userData.machineId = 'cnc-mill';
    }
  });

  return {
    cncRoot,
    roofAccessoryGroup,
    spindleHeadGroup,
    spindleRotor,
    rotaryTable,
    impellerGroup,
    impellerCutMat,
    cncFlashGroup,
    cncFlashCore,
    cncFlashCone,
    andonGreenMat,
    andonAmberMat,
    andonRedMat,
  };
}

/**
 * Builds an Automated 16-Tool HSK-63A CNC Carousel Magazine + Shielding Argon/CO2 Laser
 * Gas Twin Bottles + Aerospace Turbine Bracket Staging Rack (InstancedMesh -> ~14k sculpted
 * triangles in just 4 draw calls for authentic smart-fab density!).
 */
export function buildAtcAndGasStation(
  mats: AeroForgeMaterialKit,
  registry: DisposableRegistry,
): { group: THREE.Group; carouselWheel: THREE.Group } {
  const group = new THREE.Group();
  group.name = 'aeroforge-atc-gas-station';

  // 1. Automated 16-Tool HSK-63A Drum Magazine beside CNC (-3.25, 0, -1.55)
  const atcBase = new THREE.Group();
  atcBase.position.set(-3.35, 0, -1.65);
  atcBase.rotation.y = 0.42;
  group.add(atcBase);

  const atcStand = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.32, 0.42, 1.12, 22)),
    mats.darkSteelMat,
  );
  atcStand.position.y = 0.56;
  atcStand.castShadow = true;
  atcStand.receiveShadow = true;
  atcBase.add(atcStand);

  const carouselWheel = new THREE.Group();
  carouselWheel.position.set(0, 1.38, 0.12);
  atcBase.add(carouselWheel);

  const drumRim = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.56, 0.075, 16, 36)),
    mats.safetyAmberMat,
  );
  drumRim.castShadow = true;
  carouselWheel.add(drumRim);

  const drumHub = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.24, 0.24, 0.24, 24)),
    mats.robotServoMat,
  );
  drumHub.rotation.x = Math.PI / 2;
  carouselWheel.add(drumHub);

  // 16 Instanced Lathe-Turned HSK-63A Carbide Tool Holders around carousel drum!
  const holderProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.048, 0.0),
    new THREE.Vector2(0.052, 0.06),
    new THREE.Vector2(0.036, 0.11),
    new THREE.Vector2(0.042, 0.15),
    new THREE.Vector2(0.022, 0.24),
    new THREE.Vector2(0.014, 0.34),
    new THREE.Vector2(0.0, 0.34),
  ];
  const holderGeo = registry.track(
    normalizeBoxUvs(new THREE.LatheGeometry(holderProfile, 22), 3.0),
  );
  const holderCount = 16;
  const holderInst = new THREE.InstancedMesh(holderGeo, mats.brushedAlumMat, holderCount);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < holderCount; i += 1) {
    const a = (i / holderCount) * Math.PI * 2;
    dummy.position.set(Math.cos(a) * 0.56, Math.sin(a) * 0.56, 0);
    dummy.rotation.set(0, 0, a - Math.PI / 2);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    holderInst.setMatrixAt(i, dummy.matrix);
  }
  holderInst.instanceMatrix.needsUpdate = true;
  carouselWheel.add(holderInst);

  // 2. Three High-Pressure Argon/He/Laser-Mix Cylinders w/ Brushed-Steel Bands, Brass Gauges & Cool Cyan Rim Fill
  const bottleProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.155, 0.0),
    new THREE.Vector2(0.155, 1.18),
    new THREE.Vector2(0.144, 1.32),
    new THREE.Vector2(0.094, 1.45),
    new THREE.Vector2(0.044, 1.53),
    new THREE.Vector2(0.044, 1.63),
    new THREE.Vector2(0.0, 1.63),
  ];
  const bottleGeo = registry.track(
    normalizeBoxUvs(new THREE.LatheGeometry(bottleProfile, 26), 1.8),
  );
  const gasCylinderMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x56657a,
      map: mats.gunmetalMat.map,
      normalMap: mats.gunmetalMat.normalMap,
      roughnessMap: mats.gunmetalMat.roughnessMap,
      metalness: 0.84,
      roughness: 0.24,
      emissive: new THREE.Color(0x0b2a3c),
      emissiveIntensity: 0.48,
    }),
  );
  gasCylinderMat.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <dithering_fragment>',
      /* glsl */ `
        float cylRim = pow(1.0 - clamp(abs(dot(normalize(vNormal), normalize(vViewPosition))), 0.0, 1.0), 2.15);
        gl_FragColor.rgb += vec3(0.16, 0.62, 0.92) * cylRim * 0.68;
        #include <dithering_fragment>
      `,
    );
  };
  gasCylinderMat.customProgramCacheKey = () => 'aeroforge-cyan-rim-cylinder-v7';
  gasCylinderMat.userData.tvtCustomShader = 'GasCylinderCyanRimGLSL';

  const bottleInst = new THREE.InstancedMesh(bottleGeo, gasCylinderMat, 3);
  const bottlePositions: Array<[number, number]> = [
    [2.65, -2.55],
    [3.05, -2.55],
    [3.45, -2.55],
  ];
  bottlePositions.forEach(([bx, bz], idx) => {
    dummy.position.set(bx, 0.04, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    bottleInst.setMatrixAt(idx, dummy.matrix);
  });
  bottleInst.instanceMatrix.needsUpdate = true;
  bottleInst.castShadow = true;
  group.add(bottleInst);

  // Brushed-steel horizontal clamping bands (2 per cylinder -> 6 instances, 1 draw call) + wall cradle
  const bandGeo = registry.track(new THREE.CylinderGeometry(0.162, 0.162, 0.055, 24, 1, true));
  const bandInst = new THREE.InstancedMesh(bandGeo, mats.brushedAlumMat, 6);
  let bandIdx = 0;
  for (const [bx, bz] of bottlePositions) {
    for (const by of [0.48, 1.06]) {
      dummy.position.set(bx, by, bz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      bandInst.setMatrixAt(bandIdx++, dummy.matrix);
    }
  }
  bandInst.instanceMatrix.needsUpdate = true;
  group.add(bandInst);

  const wallCradle = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.18, 0.08, 0.14)),
    mats.brushedAlumMat,
  );
  wallCradle.position.set(3.05, 1.06, -2.68);
  group.add(wallCradle);

  // Cool cyan telemetry manifold rim bar behind bottle shoulders
  const cyanManifoldBar = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.12, 0.045, 0.045)),
    registry.track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 })),
  );
  cyanManifoldBar.position.set(3.05, 1.46, -2.38);
  group.add(cyanManifoldBar);

  // Sculpted brass regulator stems + dual-dial brass valve pressure gauges
  const valveStemGeo = registry.track(new THREE.CylinderGeometry(0.032, 0.038, 0.14, 14));
  const valveStemInst = new THREE.InstancedMesh(valveStemGeo, mats.bronzeFlangeMat, 3);
  const valveWheelGeo = registry.track(new THREE.TorusGeometry(0.058, 0.015, 12, 20));
  const valveInst = new THREE.InstancedMesh(valveWheelGeo, mats.bronzeFlangeMat, 3);
  const gaugeBodyGeo = registry.track(new THREE.CylinderGeometry(0.046, 0.046, 0.032, 18));
  gaugeBodyGeo.rotateX(Math.PI / 2);
  const gaugeBodyInst = new THREE.InstancedMesh(gaugeBodyGeo, mats.bronzeFlangeMat, 6);
  const gaugeDialGeo = registry.track(new THREE.CircleGeometry(0.036, 18));
  const gaugeDialMat = registry.track(new THREE.MeshBasicMaterial({ color: 0xe0f2fe }));
  const gaugeDialInst = new THREE.InstancedMesh(gaugeDialGeo, gaugeDialMat, 6);

  let gIdx = 0;
  bottlePositions.forEach(([bx, bz], idx) => {
    dummy.position.set(bx, 1.71, bz);
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    valveStemInst.setMatrixAt(idx, dummy.matrix);

    dummy.position.set(bx, 1.79, bz);
    dummy.rotation.set(Math.PI / 2, 0, 0);
    dummy.updateMatrix();
    valveInst.setMatrixAt(idx, dummy.matrix);

    for (const gxOff of [-0.052, 0.052]) {
      dummy.position.set(bx + gxOff, 1.72, bz + 0.075);
      dummy.rotation.set(0, 0, 0);
      dummy.updateMatrix();
      gaugeBodyInst.setMatrixAt(gIdx, dummy.matrix);

      dummy.position.set(bx + gxOff, 1.72, bz + 0.093);
      dummy.updateMatrix();
      gaugeDialInst.setMatrixAt(gIdx, dummy.matrix);
      gIdx += 1;
    }
  });
  valveStemInst.instanceMatrix.needsUpdate = true;
  valveInst.instanceMatrix.needsUpdate = true;
  gaugeBodyInst.instanceMatrix.needsUpdate = true;
  gaugeDialInst.instanceMatrix.needsUpdate = true;
  group.add(valveStemInst, valveInst, gaugeBodyInst, gaugeDialInst);

  // 3. Aerospace Finished-Parts Staging Rack (left rear bay: 12 instanced lathe-turned turbine housings!)
  const rackX = -4.65;
  const rackZ = -0.35;
  const rackFrame = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.55, 0.08, 0.72)),
    mats.darkSteelMat,
  );
  rackFrame.position.set(rackX, 0.85, rackZ);
  rackFrame.castShadow = true;
  group.add(rackFrame);

  const rackFrame2 = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.55, 0.08, 0.72)),
    mats.darkSteelMat,
  );
  rackFrame2.position.set(rackX, 1.55, rackZ);
  group.add(rackFrame2);

  const rackPostGeo = registry.track(new THREE.BoxGeometry(0.07, 1.72, 0.07));
  const rackPostInst = new THREE.InstancedMesh(rackPostGeo, mats.safetyAmberMat, 4);
  rackPostInst.castShadow = true;
  let rpIdx = 0;
  for (const rx of [-0.72, 0.72]) {
    for (const rz of [-0.32, 0.32]) {
      dummy.position.set(rackX + rx, 0.86, rackZ + rz);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.set(1, 1, 1);
      dummy.updateMatrix();
      rackPostInst.setMatrixAt(rpIdx++, dummy.matrix);
    }
  }
  rackPostInst.instanceMatrix.needsUpdate = true;
  group.add(rackPostInst);

  // 12 Instanced Sculpted Aerospace Turbine Bearing Rings on the staging rack!
  const partProfile = [
    new THREE.Vector2(0.05, 0.0),
    new THREE.Vector2(0.14, 0.0),
    new THREE.Vector2(0.14, 0.05),
    new THREE.Vector2(0.11, 0.08),
    new THREE.Vector2(0.11, 0.16),
    new THREE.Vector2(0.08, 0.2),
    new THREE.Vector2(0.05, 0.2),
    new THREE.Vector2(0.05, 0.0),
  ];
  const partGeo = registry.track(
    normalizeBoxUvs(new THREE.LatheGeometry(partProfile, 24), 3.0),
  );
  const partInst = new THREE.InstancedMesh(partGeo, mats.brushedAlumMat, 12);
  partInst.castShadow = true;
  let pIdx = 0;
  for (const shelfY of [0.9, 1.6]) {
    for (let col = 0; col < 3; col += 1) {
      for (let row = 0; row < 2; row += 1) {
        dummy.position.set(rackX - 0.44 + col * 0.44, shelfY, rackZ - 0.17 + row * 0.34);
        dummy.rotation.set(0, 0, 0);
        dummy.scale.set(1, 1, 1);
        dummy.updateMatrix();
        partInst.setMatrixAt(pIdx, dummy.matrix);
        pIdx += 1;
      }
    }
  }
  partInst.instanceMatrix.needsUpdate = true;
  group.add(partInst);

  return { group, carouselWheel };
}
