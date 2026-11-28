import {
  clampJointAngles,
  computeForwardKinematics,
  ROBOT_GEOMETRY_MM,
  solveInverseKinematics,
} from './kinematics';
import type { ActiveFaults, JointAnglesDeg, Point3Dmm } from '../types/factory';

// ============================================================================
// AEROFORGE v5.0 — LIVE PLAYABLE SMART FACTORY SIMULATION ENGINE
// Pure deterministic TypeScript engine (zero Three.js imports) driving:
//  1. 8-Directional A* Grid Pathfinding & Multi-AGV Collision-Free Navigation
//  2. End-to-End Closed-Loop Workpiece Lifecycle (Conveyor -> KR-60 IK ->
//     5-Axis CNC Machining -> Optical Vision AI -> Pneumatic Reject / Pallet)
//  3. 160-Particle Ballistic CNC Spark Kinematics (Gravity, Drag, Floor Bounce)
//  4. Overheat Dark Smoke Plume Kinematics & Interactive 3D Robot IK Commands
// ============================================================================

export type InteractiveFloorMode = 'inspect' | 'obstacle' | 'command-ik';

export type InspectableMachineId =
  | 'kr60-robot'
  | 'cnc-mill'
  | 'vision-gate'
  | 'agv-01'
  | 'agv-02';

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface GridCell {
  col: number;
  row: number;
}

export interface AStarGridConfig {
  cols: number;
  rows: number;
  cellSizeM: number;
  originX: number;
  originZ: number;
}

export interface AStarPathResult {
  path: GridCell[];
  worldPath: Vec2[];
  reachable: boolean;
  nodesExplored: number;
  replanMs: number;
  pathLengthM: number;
}

export type WorkpieceStage =
  | 'infeed-conveyor'
  | 'waiting-pickup'
  | 'robot-to-cnc'
  | 'cnc-machining'
  | 'waiting-cnc-unload'
  | 'robot-to-outbound'
  | 'outbound-conveyor'
  | 'vision-inspecting'
  | 'reject-approaching'
  | 'reject-ejected'
  | 'scrap-bin'
  | 'pallet-outbound';

export interface WorkpieceEntity {
  id: number;
  serial: string;
  stage: WorkpieceStage;
  pos: Vec3;
  vel: Vec3;
  rotY: number;
  rotX: number;
  rotZ: number;
  machined: boolean;
  machiningProgress: number; // 0..1
  isDefective: boolean;
  defectType: 'NONE' | 'MICRO-CRACK' | 'CHAMFER-BURR';
  inspected: boolean;
  tempC: number;
  stageTimer: number;
  palletSlot: number;
}

export type RobotLivePhase =
  | 'idle-ready'
  | 'pick-approach'
  | 'pick-clamp'
  | 'carry-to-cnc'
  | 'cnc-release'
  | 'retract-wait-cnc'
  | 'cnc-pick-approach'
  | 'cnc-pick-clamp'
  | 'carry-to-outbound'
  | 'outbound-release'
  | 'command-ik-hold';

export interface VisionInspectionFrame {
  serial: string;
  verdict: 'PASS' | 'DEFECT' | 'SCANNING';
  confidencePct: number;
  defectLabel: string;
  scanProgress01: number;
  bbox: { x: number; y: number; w: number; h: number };
  timestampSec: number;
  pistonArmed: boolean;
}

export interface AgvAgentState {
  id: 'agv-01' | 'agv-02';
  code: 'AGV-01' | 'AGV-02';
  colorHex: string;
  pos: Vec2;
  yawRad: number;
  speedMps: number;
  socPct: number;
  payloadKg: number;
  waypoints: GridCell[];
  waypointIndex: number;
  path: GridCell[];
  worldPath: Vec2[];
  pathIndex: number;
  status: 'navigating' | 'yielding' | 'blocked';
  nodesExplored: number;
  replanMs: number;
  distanceTraveledM: number;
}

export interface SparkParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  px: number;
  py: number;
  pz: number;
  life: number;
  maxLife: number;
  bounces: number;
}

export interface SmokeParticle {
  active: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  life: number;
  maxLife: number;
  size: number;
}

export interface CommandIkTarget {
  worldPos: Vec3;
  targetMm: Point3Dmm;
  reachable: boolean;
  clamped: boolean;
  distanceMm: number;
  maxReachMm: number;
  solvedAngles: JointAnglesDeg;
}

export interface LiveSimulationStepControls {
  activeFaults: ActiveFaults;
  externalRobotOverride: boolean;
  externalAngles?: JointAnglesDeg;
}

export interface LiveSimulationEvents {
  qaResults: Array<{ serial: string; passed: boolean }>;
  partsMachined: number;
  partsRejected: number;
}

export interface FactorySimulationState {
  timeSec: number;
  rngState: number;
  nextPartId: number;
  spawnCooldownSec: number;

  // Robot live closed-loop state
  robotPhase: RobotLivePhase;
  robotPhaseTimer: number;
  robotAngles: JointAnglesDeg;
  robotStartAngles: JointAnglesDeg;
  robotTargetAngles: JointAnglesDeg;
  carriedPartId: number | null;
  commandIkTarget: CommandIkTarget | null;

  // CNC 5-Axis Machining Center state
  cncPartId: number | null;
  cncCuttingActive: boolean;
  cncSpindlePlunge01: number;
  cncSpindleRpm: number;
  cncCutProgress01: number;

  // Conveyor, Vision AI & Pneumatic Reject Pusher state
  rollerAngleRad: number;
  visionScanActive: boolean;
  visionFlashTimer: number;
  visionLastPass: boolean;
  latestVisionFrame: VisionInspectionFrame;
  rejectPistonExtension01: number;
  rejectPistonActiveTimer: number;
  pendingDefectQueue: number;

  // Counters
  passedCount: number;
  rejectedCount: number;
  machinedCount: number;
  palletCount: number;
  scrapBinCount: number;

  // Workpieces
  workpieces: WorkpieceEntity[];

  // A* Grid & AGV Fleet
  gridConfig: AStarGridConfig;
  obstacles: Set<string>;
  agvs: [AgvAgentState, AgvAgentState];
  lastReplanMs: number;
  lastNodesExplored: number;
  agvCollisions: number;

  // Particle Pools
  sparks: SparkParticle[];
  smoke: SmokeParticle[];
}

export const SPARK_POOL_SIZE = 160;
export const SMOKE_POOL_SIZE = 48;

export const FACTORY_LAYOUT = {
  robotScale: 1.22,
  conveyorZ: 1.38,
  conveyorY: 0.84,
  conveyorInfeedX: -4.25,
  conveyorPickupX: -0.18,
  conveyorOutboundDropX: 0.82,
  visionArchX: 2.30,
  rejectPusherX: 3.10,
  outboundPalletX: 4.18,
  cncChuckPos: { x: -0.98, y: 0.94, z: -0.88 } as Vec3,
  cncHousingPos: { x: -1.72, y: 0, z: -1.38 } as Vec3,
  scrapBinPos: { x: 3.10, y: 0.24, z: 0.04 } as Vec3,
  minSafeReachMm: 220,
  maxSafeReachMm:
    ROBOT_GEOMETRY_MM.upperArmL2 +
    ROBOT_GEOMETRY_MM.forearmL3 +
    ROBOT_GEOMETRY_MM.wristToolL4 -
    20,
} as const;

export const DEFAULT_AGV_GRID: AStarGridConfig = {
  cols: 24,
  rows: 8,
  cellSizeM: 0.5,
  originX: -6.0,
  originZ: 2.25,
};

// ============================================================================
// DETERMINISTIC PRNG (MULBERRY32)
// ============================================================================

export function nextRandom(state: { rngState: number }): number {
  state.rngState = (state.rngState + 0x6d2b79f5) | 0;
  let t = Math.imul(state.rngState ^ (state.rngState >>> 15), 1 | state.rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

// ============================================================================
// A* GRID COORDINATE HELPERS & SHORTEST-PATH ENGINE
// ============================================================================

export function cellKey(col: number, row: number): string {
  return `${col},${row}`;
}

export function parseCellKey(key: string): GridCell {
  const [c, r] = key.split(',');
  return { col: Number(c), row: Number(r) };
}

export function isCellInBounds(
  col: number,
  row: number,
  grid: AStarGridConfig = DEFAULT_AGV_GRID,
): boolean {
  return col >= 0 && col < grid.cols && row >= 0 && row < grid.rows;
}

export function worldToGrid(
  x: number,
  z: number,
  grid: AStarGridConfig = DEFAULT_AGV_GRID,
): GridCell | null {
  const col = Math.floor((x - grid.originX) / grid.cellSizeM);
  const row = Math.floor((z - grid.originZ) / grid.cellSizeM);
  if (!isCellInBounds(col, row, grid)) return null;
  return { col, row };
}

export function gridToWorld(
  col: number,
  row: number,
  grid: AStarGridConfig = DEFAULT_AGV_GRID,
): Vec2 {
  return {
    x: grid.originX + (col + 0.5) * grid.cellSizeM,
    z: grid.originZ + (row + 0.5) * grid.cellSizeM,
  };
}

const DIRS_8: ReadonlyArray<{ dc: number; dr: number; cost: number }> = [
  { dc: 1, dr: 0, cost: 1 },
  { dc: -1, dr: 0, cost: 1 },
  { dc: 0, dr: 1, cost: 1 },
  { dc: 0, dr: -1, cost: 1 },
  { dc: 1, dr: 1, cost: Math.SQRT2 },
  { dc: 1, dr: -1, cost: Math.SQRT2 },
  { dc: -1, dr: 1, cost: Math.SQRT2 },
  { dc: -1, dr: -1, cost: Math.SQRT2 },
];

function octileHeuristic(a: GridCell, b: GridCell): number {
  const dx = Math.abs(a.col - b.col);
  const dy = Math.abs(a.row - b.row);
  return Math.max(dx, dy) + (Math.SQRT2 - 1) * Math.min(dx, dy);
}

/**
 * Exact 8-directional A* Grid Pathfinding with diagonal corner-cutting guard
 * and admissible Octile distance heuristic.
 */
export function findAStarPath(
  start: GridCell,
  goal: GridCell,
  obstacles: ReadonlySet<string>,
  grid: AStarGridConfig = DEFAULT_AGV_GRID,
): AStarPathResult {
  const t0 = typeof performance !== 'undefined' ? performance.now() : 0;

  if (
    !isCellInBounds(start.col, start.row, grid) ||
    !isCellInBounds(goal.col, goal.row, grid) ||
    obstacles.has(cellKey(goal.col, goal.row))
  ) {
    const t1 = typeof performance !== 'undefined' ? performance.now() : 0;
    return {
      path: [],
      worldPath: [],
      reachable: false,
      nodesExplored: 0,
      replanMs: Math.max(0.01, Math.round((t1 - t0) * 100) / 100),
      pathLengthM: 0,
    };
  }

  const totalCells = grid.cols * grid.rows;
  const idxOf = (c: number, r: number) => r * grid.cols + c;
  const startIdx = idxOf(start.col, start.row);
  const goalIdx = idxOf(goal.col, goal.row);

  if (startIdx === goalIdx) {
    const w = gridToWorld(start.col, start.row, grid);
    return {
      path: [{ col: start.col, row: start.row }],
      worldPath: [w],
      reachable: true,
      nodesExplored: 1,
      replanMs: 0.02,
      pathLengthM: 0,
    };
  }

  const gScore = new Float64Array(totalCells);
  const fScore = new Float64Array(totalCells);
  const cameFrom = new Int32Array(totalCells);
  const closed = new Uint8Array(totalCells);
  const inOpen = new Uint8Array(totalCells);

  gScore.fill(Infinity);
  fScore.fill(Infinity);
  cameFrom.fill(-1);

  gScore[startIdx] = 0;
  fScore[startIdx] = octileHeuristic(start, goal);

  const openList: number[] = [startIdx];
  inOpen[startIdx] = 1;

  let nodesExplored = 0;
  let found = false;

  while (openList.length > 0) {
    // Pick lowest fScore node (fast linear scan for 192-cell grid -> ~0.04ms!)
    let bestPos = 0;
    let current = openList[0];
    let bestF = fScore[current];
    for (let i = 1; i < openList.length; i += 1) {
      const idx = openList[i];
      const f = fScore[idx];
      if (f < bestF - 1e-9 || (Math.abs(f - bestF) <= 1e-9 && gScore[idx] > gScore[current])) {
        bestF = f;
        current = idx;
        bestPos = i;
      }
    }

    openList[bestPos] = openList[openList.length - 1];
    openList.pop();
    inOpen[current] = 0;

    if (current === goalIdx) {
      found = true;
      break;
    }

    closed[current] = 1;
    nodesExplored += 1;

    const cCol = current % grid.cols;
    const cRow = (current - cCol) / grid.cols;

    for (const dir of DIRS_8) {
      const nCol = cCol + dir.dc;
      const nRow = cRow + dir.dr;
      if (!isCellInBounds(nCol, nRow, grid)) continue;
      if (obstacles.has(cellKey(nCol, nRow))) continue;

      // Prevent diagonal corner cutting around solid safety pallet crates
      if (dir.dc !== 0 && dir.dr !== 0) {
        if (
          obstacles.has(cellKey(cCol + dir.dc, cRow)) ||
          obstacles.has(cellKey(cCol, cRow + dir.dr))
        ) {
          continue;
        }
      }

      const nIdx = idxOf(nCol, nRow);
      if (closed[nIdx]) continue;

      const tentativeG = gScore[current] + dir.cost;
      if (tentativeG < gScore[nIdx]) {
        cameFrom[nIdx] = current;
        gScore[nIdx] = tentativeG;
        fScore[nIdx] = tentativeG + octileHeuristic({ col: nCol, row: nRow }, goal);
        if (!inOpen[nIdx]) {
          openList.push(nIdx);
          inOpen[nIdx] = 1;
        }
      }
    }
  }

  const t1 = typeof performance !== 'undefined' ? performance.now() : 0;
  const replanMs = Math.max(0.04, Math.round((t1 - t0) * 100) / 100);

  if (!found) {
    return {
      path: [],
      worldPath: [],
      reachable: false,
      nodesExplored,
      replanMs,
      pathLengthM: 0,
    };
  }

  const rev: GridCell[] = [];
  let cur = goalIdx;
  while (cur !== -1) {
    const col = cur % grid.cols;
    const row = (cur - col) / grid.cols;
    rev.push({ col, row });
    cur = cameFrom[cur];
  }
  rev.reverse();

  const worldPath = rev.map((cell) => gridToWorld(cell.col, cell.row, grid));
  let pathLengthM = 0;
  for (let i = 1; i < worldPath.length; i += 1) {
    pathLengthM += Math.hypot(
      worldPath[i].x - worldPath[i - 1].x,
      worldPath[i].z - worldPath[i - 1].z,
    );
  }

  return {
    path: rev,
    worldPath,
    reachable: true,
    nodesExplored,
    replanMs,
    pathLengthM: Math.round(pathLengthM * 100) / 100,
  };
}

/**
 * Curated industrial slalom chicane maze preset (13 yellow/black safety pallets)
 * that forces both AGV-01 and AGV-02 to compute dramatic S-curve A* detours
 * while preserving every dock and keeping routes solvable with 0 collisions.
 */
export function createMazePresetObstacles(): Set<string> {
  const coords: Array<[number, number]> = [
    // Left baffle wall (forces south detour rows 5..7)
    [6, 0],
    [6, 1],
    [6, 2],
    [6, 3],
    [6, 4],
    // Center baffle wall (forces north detour rows 0..1)
    [11, 2],
    [11, 3],
    [11, 4],
    [11, 5],
    [11, 6],
    [11, 7],
    // Right baffle wall (forces south detour rows 5..7)
    [16, 0],
    [16, 1],
    [16, 2],
    [16, 3],
    [16, 4],
  ];
  return new Set(coords.map(([c, r]) => cellKey(c, r)));
}

// ============================================================================
// ROBOT IK SOLVER HELPERS FOR LIVE MANUFACTURING CYCLES
// ============================================================================

export function worldToRobotMm(worldPos: Vec3): Point3Dmm {
  const s = FACTORY_LAYOUT.robotScale;
  return {
    x: (worldPos.x / s) * 1000,
    y: (worldPos.y / s) * 1000,
    z: (worldPos.z / s) * 1000,
  };
}

export function robotMmToWorld(mm: Point3Dmm): Vec3 {
  const s = FACTORY_LAYOUT.robotScale;
  return {
    x: (mm.x / 1000) * s,
    y: (mm.y / 1000) * s,
    z: (mm.z / 1000) * s,
  };
}

function solveRobotPoseForWorld(
  worldPos: Vec3,
  toolPitchDeg: number,
  gripper: number,
  j5Deg = 0,
): JointAnglesDeg {
  const res = solveInverseKinematics(worldToRobotMm(worldPos), toolPitchDeg, j5Deg, gripper);
  return res.angles;
}

const ROBOT_POSES = {
  readyHome: { j1: -28, j2: 10, j3: 8, j4: 48, j5: 0, gripper: 82 } as JointAnglesDeg,
  pickHover: solveRobotPoseForWorld(
    { x: FACTORY_LAYOUT.conveyorPickupX, y: FACTORY_LAYOUT.conveyorY + 0.36, z: FACTORY_LAYOUT.conveyorZ },
    168,
    84,
    0,
  ),
  pickClamp: solveRobotPoseForWorld(
    { x: FACTORY_LAYOUT.conveyorPickupX, y: FACTORY_LAYOUT.conveyorY + 0.04, z: FACTORY_LAYOUT.conveyorZ },
    174,
    14,
    0,
  ),
  transitMid: { j1: 18, j2: -4, j3: -10, j4: 72, j5: 10, gripper: 14 } as JointAnglesDeg,
  cncHover: solveRobotPoseForWorld(
    { x: FACTORY_LAYOUT.cncChuckPos.x, y: FACTORY_LAYOUT.cncChuckPos.y + 0.34, z: FACTORY_LAYOUT.cncChuckPos.z },
    166,
    14,
    -15,
  ),
  cncPlace: solveRobotPoseForWorld(
    { x: FACTORY_LAYOUT.cncChuckPos.x, y: FACTORY_LAYOUT.cncChuckPos.y + 0.05, z: FACTORY_LAYOUT.cncChuckPos.z },
    172,
    82,
    -15,
  ),
  cncStandby: { j1: 68, j2: 2, j3: 4, j4: 52, j5: 0, gripper: 82 } as JointAnglesDeg,
  cncPickClamp: solveRobotPoseForWorld(
    { x: FACTORY_LAYOUT.cncChuckPos.x, y: FACTORY_LAYOUT.cncChuckPos.y + 0.05, z: FACTORY_LAYOUT.cncChuckPos.z },
    172,
    14,
    -15,
  ),
  outboundHover: solveRobotPoseForWorld(
    { x: FACTORY_LAYOUT.conveyorOutboundDropX, y: FACTORY_LAYOUT.conveyorY + 0.34, z: FACTORY_LAYOUT.conveyorZ },
    168,
    14,
    15,
  ),
  outboundRelease: solveRobotPoseForWorld(
    { x: FACTORY_LAYOUT.conveyorOutboundDropX, y: FACTORY_LAYOUT.conveyorY + 0.04, z: FACTORY_LAYOUT.conveyorZ },
    174,
    84,
    15,
  ),
};

function smoothstep01(t: number): number {
  const x = Math.min(1, Math.max(0, t));
  return x * x * (3 - 2 * x);
}

function lerpAngle(a: number, b: number, u: number): number {
  return a + (b - a) * u;
}

function lerpJoints(a: JointAnglesDeg, b: JointAnglesDeg, u: number): JointAnglesDeg {
  const s = smoothstep01(u);
  return clampJointAngles({
    j1: lerpAngle(a.j1, b.j1, s),
    j2: lerpAngle(a.j2, b.j2, s),
    j3: lerpAngle(a.j3, b.j3, s),
    j4: lerpAngle(a.j4, b.j4, s),
    j5: lerpAngle(a.j5, b.j5, s),
    gripper: lerpAngle(a.gripper, b.gripper, s),
  });
}

// ============================================================================
// BALLISTIC SPARK & SMOKE PARTICLE KINEMATICS
// ============================================================================

export function createSparkPool(size = SPARK_POOL_SIZE): SparkParticle[] {
  const pool: SparkParticle[] = [];
  for (let i = 0; i < size; i += 1) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      px: 0,
      py: 0,
      pz: 0,
      life: 0,
      maxLife: 0.6,
      bounces: 0,
    });
  }
  return pool;
}

export function createSmokePool(size = SMOKE_POOL_SIZE): SmokeParticle[] {
  const pool: SmokeParticle[] = [];
  for (let i = 0; i < size; i += 1) {
    pool.push({
      active: false,
      x: 0,
      y: 0,
      z: 0,
      vx: 0,
      vy: 0,
      vz: 0,
      life: 0,
      maxLife: 2.0,
      size: 0.25,
    });
  }
  return pool;
}

/**
 * Steps 160 ballistic incandescent CNC cutting spark particles with gravity (-9.81 m/s²),
 * tangential spray dispersion, air drag, and floor bounce restitution (e = 0.42).
 */
export function stepSparkParticles(
  sparks: SparkParticle[],
  dt: number,
  emitActive: boolean,
  origin: Vec3,
  rng: { rngState: number },
): number {
  const gravity = -9.81;
  const drag = Math.exp(-1.35 * dt);
  const spawnBudget = emitActive ? Math.max(4, Math.round(dt * 340)) : 0;
  let spawned = 0;
  let activeCount = 0;

  for (let i = 0; i < sparks.length; i += 1) {
    const p = sparks[i];
    if (p.active) {
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;

      p.vy += gravity * dt;
      p.vx *= drag;
      p.vy *= drag;
      p.vz *= drag;

      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;

      // Floor collision bounce with restitution & friction
      if (p.y <= 0.025) {
        p.y = 0.025;
        if (p.vy < -0.25) {
          p.vy = -p.vy * 0.42;
          p.vx *= 0.68;
          p.vz *= 0.68;
          p.bounces += 1;
        } else {
          p.vy = 0;
          p.vx *= 0.55;
          p.vz *= 0.55;
        }
      }

      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
      } else {
        activeCount += 1;
      }
    }

    if (!p.active && spawned < spawnBudget) {
      const azimuth = nextRandom(rng) * Math.PI * 2;
      // Bias spray slightly forward (+X, +Z) out of open CNC glass bay so sparks shine dramatically!
      const biasDir = nextRandom(rng) < 0.68 ? 0.65 : 0;
      const speed = 1.6 + nextRandom(rng) * 3.4;
      const elev = 0.15 + nextRandom(rng) * 0.95;

      p.active = true;
      p.x = origin.x + (nextRandom(rng) - 0.5) * 0.12;
      p.y = origin.y + 0.06 + (nextRandom(rng) - 0.5) * 0.05;
      p.z = origin.z + (nextRandom(rng) - 0.5) * 0.12;
      p.px = p.x;
      p.py = p.y;
      p.pz = p.z;
      p.vx = Math.cos(azimuth) * speed + biasDir * 1.1;
      p.vy = elev * speed * 0.95 + 0.7;
      p.vz = Math.sin(azimuth) * speed + biasDir * 1.25;
      p.maxLife = 0.38 + nextRandom(rng) * 0.58;
      p.life = p.maxLife;
      p.bounces = 0;
      spawned += 1;
      activeCount += 1;
    }
  }

  return activeCount;
}

/**
 * Steps billowing dark thermal smoke particles emitted during bearing overheat faults.
 */
export function stepSmokeParticles(
  smoke: SmokeParticle[],
  dt: number,
  emitActive: boolean,
  origin: Vec3,
  rng: { rngState: number },
): number {
  const spawnBudget = emitActive ? Math.max(1, Math.round(dt * 22)) : 0;
  let spawned = 0;
  let activeCount = 0;

  for (let i = 0; i < smoke.length; i += 1) {
    const p = smoke[i];
    if (p.active) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.vy += 0.35 * dt; // warm thermal buoyancy
      p.size += dt * 0.42;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
      } else {
        activeCount += 1;
      }
    }

    if (!p.active && spawned < spawnBudget) {
      p.active = true;
      p.x = origin.x + (nextRandom(rng) - 0.5) * 0.36;
      p.y = origin.y + nextRandom(rng) * 0.14;
      p.z = origin.z + (nextRandom(rng) - 0.5) * 0.36;
      p.vx = (nextRandom(rng) - 0.5) * 0.38;
      p.vy = 0.75 + nextRandom(rng) * 0.65;
      p.vz = (nextRandom(rng) - 0.5) * 0.38;
      p.maxLife = 1.6 + nextRandom(rng) * 1.1;
      p.life = p.maxLife;
      p.size = 0.24 + nextRandom(rng) * 0.18;
      spawned += 1;
      activeCount += 1;
    }
  }

  return activeCount;
}

// ============================================================================
// AGV REPLANNING & OBSTACLE MANAGEMENT
// ============================================================================

export function replanAllAgvs(state: FactorySimulationState): void {
  let totalNodes = 0;
  let totalMs = 0;

  for (const agv of state.agvs) {
    const startCell = worldToGrid(agv.pos.x, agv.pos.z, state.gridConfig) ?? agv.waypoints[0];
    const goalCell = agv.waypoints[agv.waypointIndex];
    const result = findAStarPath(startCell, goalCell, state.obstacles, state.gridConfig);

    agv.nodesExplored = result.nodesExplored;
    agv.replanMs = result.replanMs;
    totalNodes += result.nodesExplored;
    totalMs += result.replanMs;

    if (result.reachable && result.worldPath.length > 0) {
      agv.path = result.path;
      agv.worldPath = result.worldPath;
      agv.pathIndex = Math.min(1, result.worldPath.length - 1);
      agv.status = 'navigating';
    } else {
      agv.path = [];
      agv.worldPath = [];
      agv.pathIndex = 0;
      agv.status = 'blocked';
    }
  }

  state.lastNodesExplored = totalNodes;
  state.lastReplanMs = Math.max(0.06, Math.round(totalMs * 100) / 100);
}

/**
 * Toggles a physical yellow/black safety pallet obstacle on a walkable grid cell.
 * Protects cells currently occupied by an AGV chassis or primary docks so collisions remain 0.
 */
export function toggleFloorObstacle(
  state: FactorySimulationState,
  col: number,
  row: number,
): { changed: boolean; placed: boolean; reason?: string } {
  if (!isCellInBounds(col, row, state.gridConfig)) {
    return { changed: false, placed: false, reason: 'OUT_OF_BOUNDS' };
  }

  const key = cellKey(col, row);
  if (state.obstacles.has(key)) {
    state.obstacles.delete(key);
    replanAllAgvs(state);
    return { changed: true, placed: false };
  }

  // Prevent dropping directly onto an AGV chassis
  const cellCenter = gridToWorld(col, row, state.gridConfig);
  for (const agv of state.agvs) {
    const dist = Math.hypot(agv.pos.x - cellCenter.x, agv.pos.z - cellCenter.z);
    if (dist < 0.72) {
      return { changed: false, placed: false, reason: 'OCCUPIED_BY_AGV' };
    }
  }

  state.obstacles.add(key);
  replanAllAgvs(state);
  return { changed: true, placed: true };
}

export function clearFloorObstacles(state: FactorySimulationState): void {
  state.obstacles.clear();
  replanAllAgvs(state);
}

export function applyMazePreset(state: FactorySimulationState): void {
  const preset = createMazePresetObstacles();
  // Stage AGV-01 at East Dock (20, 1) and AGV-02 at West Dock (2, 6) so all 17 slalom
  // baffle pallets deploy unbroken and both AGVs immediately solve dramatic S-curve A* routes!
  const eastStart = gridToWorld(20, 1, state.gridConfig);
  const westStart = gridToWorld(2, 6, state.gridConfig);

  state.agvs[0].pos = { ...eastStart };
  state.agvs[0].yawRad = Math.PI;
  state.agvs[0].waypointIndex = 1; // Heading to West Dock (2, 5) through full S-curve

  state.agvs[1].pos = { ...westStart };
  state.agvs[1].yawRad = 0;
  state.agvs[1].waypointIndex = 1; // Heading to East Dock (21, 6) through full S-curve

  state.obstacles = preset;
  replanAllAgvs(state);
}

// ============================================================================
// DIRECT INTERACTION COMMANDS (DEFECT INJECT + 3D CLICK-TO-MOVE IK)
// ============================================================================

/**
 * Flags the next uninspected machined part approaching the AI Optical Vision Gate
 * as defective (MICRO-CRACK), or accelerates a machined defective bracket right into
 * the optical tunnel so the user gets immediate visual feedback + pneumatic rejection!
 */
export function injectDefectivePart(state: FactorySimulationState): WorkpieceEntity {
  state.pendingDefectQueue += 1;

  // Prefer flagging an outbound part already close upstream of the Vision Arch
  const outboundCandidate = state.workpieces
    .filter(
      (p) =>
        p.stage === 'outbound-conveyor' &&
        !p.inspected &&
        p.pos.x >= FACTORY_LAYOUT.visionArchX - 0.85 &&
        p.pos.x < FACTORY_LAYOUT.visionArchX - 0.12,
    )
    .sort((a, b) => b.pos.x - a.pos.x)[0];

  if (outboundCandidate) {
    outboundCandidate.isDefective = true;
    outboundCandidate.defectType = 'MICRO-CRACK';
    state.pendingDefectQueue = Math.max(0, state.pendingDefectQueue - 1);
    return outboundCandidate;
  }

  // Otherwise spawn a freshly machined defective part just upstream of the Vision Gate
  // for crisp, immediate Vision AI detection + Pneumatic Reject Piston punch!
  const id = state.nextPartId;
  state.nextPartId += 1;
  const part: WorkpieceEntity = {
    id,
    serial: `AF-BRK-${String(id).padStart(4, '0')}`,
    stage: 'outbound-conveyor',
    pos: {
      x: FACTORY_LAYOUT.visionArchX - 0.46,
      y: FACTORY_LAYOUT.conveyorY,
      z: FACTORY_LAYOUT.conveyorZ,
    },
    vel: { x: 0, y: 0, z: 0 },
    rotY: 0,
    rotX: 0,
    rotZ: 0,
    machined: true,
    machiningProgress: 1,
    isDefective: true,
    defectType: 'MICRO-CRACK',
    inspected: false,
    tempC: 104,
    stageTimer: 0,
    palletSlot: -1,
  };
  state.workpieces.push(part);
  state.pendingDefectQueue = Math.max(0, state.pendingDefectQueue - 1);
  return part;
}

/**
 * Commands the 6-Axis KR-60 robot arm to reach directly to a clicked 3D world coordinate
 * using exact analytical Inverse Kinematics (`solveInverseKinematics`).
 */
export function commandRobotTarget3D(
  state: FactorySimulationState,
  worldPos: Vec3,
): CommandIkTarget {
  const clampedWorldY = Math.max(0.28, Math.min(2.05, worldPos.y));
  const targetWorld: Vec3 = { x: worldPos.x, y: clampedWorldY, z: worldPos.z };
  const targetMm = worldToRobotMm(targetWorld);
  const horizDistMm = Math.hypot(targetMm.x, targetMm.z);
  const totalDistMm = Math.hypot(
    horizDistMm - ROBOT_GEOMETRY_MM.shoulderOffsetA1,
    targetMm.y - ROBOT_GEOMETRY_MM.baseHeightD1,
  );

  const solved = solveInverseKinematics(targetMm, 152, 0, 35);
  const withinCylindricalEnvelope =
    solved.reachable &&
    horizDistMm >= FACTORY_LAYOUT.minSafeReachMm &&
    totalDistMm <= FACTORY_LAYOUT.maxSafeReachMm &&
    targetMm.y >= 150;

  const cmd: CommandIkTarget = {
    worldPos: targetWorld,
    targetMm,
    reachable: withinCylindricalEnvelope,
    clamped: !withinCylindricalEnvelope || solved.clamped,
    distanceMm: Math.round(totalDistMm),
    maxReachMm: FACTORY_LAYOUT.maxSafeReachMm,
    solvedAngles: solved.angles,
  };

  state.commandIkTarget = cmd;
  state.robotPhase = 'command-ik-hold';
  state.robotPhaseTimer = 0;
  state.robotStartAngles = { ...state.robotAngles };
  state.robotTargetAngles = { ...solved.angles };

  return cmd;
}

export function resumeAutoCycle(state: FactorySimulationState): void {
  state.commandIkTarget = null;
  if (state.robotPhase === 'command-ik-hold') {
    state.robotPhase = 'idle-ready';
    state.robotPhaseTimer = 0;
    state.robotStartAngles = { ...state.robotAngles };
    state.robotTargetAngles = { ...ROBOT_POSES.readyHome };
  }
}

// ============================================================================
// INITIAL PRE-WARMED LIVE FACTORY STATE
// ============================================================================

export function createInitialFactorySimulation(seed = 20261128): FactorySimulationState {
  const grid = { ...DEFAULT_AGV_GRID };

  const agv1Waypoints: GridCell[] = [
    { col: 21, row: 1 }, // Outbound QA Pallet Dock
    { col: 2, row: 5 }, // West Raw Billet Staging Dock
    { col: 9, row: 1 }, // Mid-Bay Inspection Buffer
  ];

  const agv2Waypoints: GridCell[] = [
    { col: 2, row: 1 }, // West CNC Tooling Dock
    { col: 21, row: 6 }, // East Charging / Shipping Bay
    { col: 13, row: 6 }, // South Staging Buffer
  ];

  const agv1Start = gridToWorld(20, 1, grid);
  const agv2Start = gridToWorld(3, 6, grid);

  const agv1: AgvAgentState = {
    id: 'agv-01',
    code: 'AGV-01',
    colorHex: '#22d3ee',
    pos: { ...agv1Start },
    yawRad: Math.PI,
    speedMps: 1.45,
    socPct: 89,
    payloadKg: 420,
    waypoints: agv1Waypoints,
    waypointIndex: 1,
    path: [],
    worldPath: [],
    pathIndex: 0,
    status: 'navigating',
    nodesExplored: 0,
    replanMs: 0.12,
    distanceTraveledM: 0,
  };

  const agv2: AgvAgentState = {
    id: 'agv-02',
    code: 'AGV-02',
    colorHex: '#84cc16',
    pos: { ...agv2Start },
    yawRad: 0,
    speedMps: 1.32,
    socPct: 78,
    payloadKg: 310,
    waypoints: agv2Waypoints,
    waypointIndex: 1,
    path: [],
    worldPath: [],
    pathIndex: 0,
    status: 'navigating',
    nodesExplored: 0,
    replanMs: 0.12,
    distanceTraveledM: 0,
  };

  // Pre-warmed workpieces so the very first rendered frame is ALIVE with:
  //  - Part #101 & #102 stacked gleaming on Outbound Pallet
  //  - Part #103 gliding through the Optical Vision Tunnel (PASS 99.4%!)
  //  - Part #104 actively getting machined inside 5-Axis CNC with 160 orange sparks!
  //  - Part #105 arriving at Conveyor Pickup Sensor ready for KR-60 pick!
  //  - Part #106 rolling down Infeed Conveyor!
  const initialWorkpieces: WorkpieceEntity[] = [
    {
      id: 101,
      serial: 'AF-BRK-0101',
      stage: 'pallet-outbound',
      pos: { x: FACTORY_LAYOUT.outboundPalletX - 0.14, y: FACTORY_LAYOUT.conveyorY + 0.01, z: FACTORY_LAYOUT.conveyorZ - 0.12 },
      vel: { x: 0, y: 0, z: 0 },
      rotY: 0,
      rotX: 0,
      rotZ: 0,
      machined: true,
      machiningProgress: 1,
      isDefective: false,
      defectType: 'NONE',
      inspected: true,
      tempC: 48,
      stageTimer: 12,
      palletSlot: 0,
    },
    {
      id: 102,
      serial: 'AF-BRK-0102',
      stage: 'pallet-outbound',
      pos: { x: FACTORY_LAYOUT.outboundPalletX + 0.14, y: FACTORY_LAYOUT.conveyorY + 0.01, z: FACTORY_LAYOUT.conveyorZ + 0.12 },
      vel: { x: 0, y: 0, z: 0 },
      rotY: 0,
      rotX: 0,
      rotZ: 0,
      machined: true,
      machiningProgress: 1,
      isDefective: false,
      defectType: 'NONE',
      inspected: true,
      tempC: 56,
      stageTimer: 6,
      palletSlot: 1,
    },
    {
      id: 103,
      serial: 'AF-BRK-0103',
      stage: 'outbound-conveyor',
      pos: { x: 1.85, y: FACTORY_LAYOUT.conveyorY, z: FACTORY_LAYOUT.conveyorZ },
      vel: { x: 0, y: 0, z: 0 },
      rotY: 0,
      rotX: 0,
      rotZ: 0,
      machined: true,
      machiningProgress: 1,
      isDefective: false,
      defectType: 'NONE',
      inspected: false,
      tempC: 86,
      stageTimer: 0,
      palletSlot: -1,
    },
    {
      id: 104,
      serial: 'AF-BRK-0104',
      stage: 'cnc-machining',
      pos: { ...FACTORY_LAYOUT.cncChuckPos },
      vel: { x: 0, y: 0, z: 0 },
      rotY: 0,
      rotX: 0,
      rotZ: 0,
      machined: false,
      machiningProgress: 0.35,
      isDefective: false,
      defectType: 'NONE',
      inspected: false,
      tempC: 112,
      stageTimer: 0.85,
      palletSlot: -1,
    },
    {
      id: 105,
      serial: 'AF-BRK-0105',
      stage: 'infeed-conveyor',
      pos: { x: -1.65, y: FACTORY_LAYOUT.conveyorY, z: FACTORY_LAYOUT.conveyorZ },
      vel: { x: 0, y: 0, z: 0 },
      rotY: 0,
      rotX: 0,
      rotZ: 0,
      machined: false,
      machiningProgress: 0,
      isDefective: false,
      defectType: 'NONE',
      inspected: false,
      tempC: 29,
      stageTimer: 0,
      palletSlot: -1,
    },
    {
      id: 106,
      serial: 'AF-BRK-0106',
      stage: 'infeed-conveyor',
      pos: { x: -3.55, y: FACTORY_LAYOUT.conveyorY, z: FACTORY_LAYOUT.conveyorZ },
      vel: { x: 0, y: 0, z: 0 },
      rotY: 0,
      rotX: 0,
      rotZ: 0,
      machined: false,
      machiningProgress: 0,
      isDefective: false,
      defectType: 'NONE',
      inspected: false,
      tempC: 28,
      stageTimer: 0,
      palletSlot: -1,
    },
  ];

  const state: FactorySimulationState = {
    timeSec: 0,
    rngState: seed,
    nextPartId: 107,
    spawnCooldownSec: 1.5,

    robotPhase: 'retract-wait-cnc',
    robotPhaseTimer: 0,
    robotAngles: { ...ROBOT_POSES.cncStandby },
    robotStartAngles: { ...ROBOT_POSES.cncStandby },
    robotTargetAngles: { ...ROBOT_POSES.cncStandby },
    carriedPartId: null,
    commandIkTarget: null,

    cncPartId: 104,
    cncCuttingActive: true,
    cncSpindlePlunge01: 1,
    cncSpindleRpm: 18400,
    cncCutProgress01: 0.35,

    rollerAngleRad: 0,
    visionScanActive: false,
    visionFlashTimer: 0,
    visionLastPass: true,
    latestVisionFrame: {
      serial: 'AF-BRK-0102',
      verdict: 'PASS',
      confidencePct: 99.4,
      defectLabel: 'SURFACE TOL <= 0.012MM',
      scanProgress01: 1,
      bbox: { x: 0.24, y: 0.28, w: 0.52, h: 0.44 },
      timestampSec: 0,
      pistonArmed: false,
    },
    rejectPistonExtension01: 0,
    rejectPistonActiveTimer: 0,
    pendingDefectQueue: 0,

    passedCount: 2,
    rejectedCount: 0,
    machinedCount: 3,
    palletCount: 2,
    scrapBinCount: 0,

    workpieces: initialWorkpieces,

    gridConfig: grid,
    obstacles: new Set<string>(),
    agvs: [agv1, agv2],
    lastReplanMs: 0.14,
    lastNodesExplored: 0,
    agvCollisions: 0,

    sparks: createSparkPool(SPARK_POOL_SIZE),
    smoke: createSmokePool(SMOKE_POOL_SIZE),
  };

  replanAllAgvs(state);

  // Pre-seed 0.25s of ballistic sparks so the initial frame shows an immediate incandescent CNC spark shower!
  for (let i = 0; i < 12; i += 1) {
    stepSparkParticles(state.sparks, 0.02, true, FACTORY_LAYOUT.cncChuckPos, state);
  }

  return state;
}

// ============================================================================
// MAIN 60FPS DETERMINISTIC CLOSED-LOOP SIMULATION STEP
// ============================================================================

function transitionRobotPhase(
  state: FactorySimulationState,
  nextPhase: RobotLivePhase,
  targetAngles: JointAnglesDeg,
): void {
  state.robotPhase = nextPhase;
  state.robotPhaseTimer = 0;
  state.robotStartAngles = { ...state.robotAngles };
  state.robotTargetAngles = { ...targetAngles };
}

function getPalletSlotPosition(slot: number): Vec3 {
  const layer = Math.floor(slot / 4);
  const idx = slot % 4;
  const ox = idx % 2 === 0 ? -0.14 : 0.14;
  const oz = idx < 2 ? -0.13 : 0.13;
  return {
    x: FACTORY_LAYOUT.outboundPalletX + ox,
    y: FACTORY_LAYOUT.conveyorY + 0.01 + layer * 0.125,
    z: FACTORY_LAYOUT.conveyorZ + oz,
  };
}

export function stepFactorySimulation(
  state: FactorySimulationState,
  rawDt: number,
  controls: LiveSimulationStepControls,
): LiveSimulationEvents {
  const dt = Math.min(0.05, Math.max(0.001, rawDt));
  state.timeSec += dt;

  const events: LiveSimulationEvents = {
    qaResults: [],
    partsMachined: 0,
    partsRejected: 0,
  };

  const faults = controls.activeFaults;
  const conveyorHalted = faults['conveyor-jam'];
  const speedFactor = faults['grid-sag'] ? 0.62 : 1.0;
  const beltSpeed = conveyorHalted ? 0 : 0.88 * speedFactor;

  state.rollerAngleRad += dt * beltSpeed * 5.2;

  // 1. SPAWN NEW RAW ALUMINUM BILLETS ON INFEED ROLLER CONVEYOR
  state.spawnCooldownSec -= dt;
  const leftmostInfeed = state.workpieces
    .filter((p) => p.stage === 'infeed-conveyor' || p.stage === 'waiting-pickup')
    .reduce((minX, p) => Math.min(minX, p.pos.x), Infinity);
  const infeedCount = state.workpieces.filter(
    (p) => p.stage === 'infeed-conveyor' || p.stage === 'waiting-pickup',
  ).length;

  if (
    !conveyorHalted &&
    state.spawnCooldownSec <= 0 &&
    infeedCount < 3 &&
    leftmostInfeed > FACTORY_LAYOUT.conveyorInfeedX + 1.45
  ) {
    const id = state.nextPartId;
    state.nextPartId += 1;
    state.workpieces.push({
      id,
      serial: `AF-BRK-${String(id).padStart(4, '0')}`,
      stage: 'infeed-conveyor',
      pos: {
        x: FACTORY_LAYOUT.conveyorInfeedX,
        y: FACTORY_LAYOUT.conveyorY,
        z: FACTORY_LAYOUT.conveyorZ,
      },
      vel: { x: 0, y: 0, z: 0 },
      rotY: 0,
      rotX: 0,
      rotZ: 0,
      machined: false,
      machiningProgress: 0,
      isDefective: false,
      defectType: 'NONE',
      inspected: false,
      tempC: 28,
      stageTimer: 0,
      palletSlot: -1,
    });
    state.spawnCooldownSec = 2.4;
  }

  // 2. STEP CONVEYOR, CNC MACHINING, VISION TUNNEL & PNEUMATIC REJECT PHYSICS
  let visionCurrentlyScanning = false;

  for (const part of state.workpieces) {
    part.stageTimer += dt;

    // Natural thermal cooling on ambient air when not being milled
    if (part.stage !== 'cnc-machining' && part.tempC > 29) {
      part.tempC = Math.max(29, part.tempC - dt * 5.2);
    }

    if (part.stage === 'infeed-conveyor') {
      if (!conveyorHalted) {
        // Keep safe spacing behind any part ahead on the infeed lane
        const blockingAhead = state.workpieces.some(
          (other) =>
            other.id !== part.id &&
            (other.stage === 'infeed-conveyor' || other.stage === 'waiting-pickup') &&
            other.pos.x > part.pos.x &&
            other.pos.x - part.pos.x < 0.92,
        );
        if (!blockingAhead) {
          part.pos.x += beltSpeed * dt;
        }
        if (part.pos.x >= FACTORY_LAYOUT.conveyorPickupX) {
          part.pos.x = FACTORY_LAYOUT.conveyorPickupX;
          part.stage = 'waiting-pickup';
          part.stageTimer = 0;
        }
      }
    } else if (part.stage === 'cnc-machining') {
      const cutDuration = faults['grid-sag'] ? 3.2 : 2.35;
      part.machiningProgress = Math.min(1, part.stageTimer / cutDuration);
      state.cncCutProgress01 = part.machiningProgress;
      state.cncCuttingActive = true;
      state.cncSpindlePlunge01 = Math.min(1, state.cncSpindlePlunge01 + dt * 3.8);
      state.cncSpindleRpm = faults['grid-sag'] ? 12600 : 18400;
      part.tempC = Math.min(126, 44 + part.machiningProgress * 82 + (faults['spindle-overheat'] ? 14 : 0));

      // Visually morph from raw aluminum block into gleaming milled aerospace bracket past 55% cut
      if (part.machiningProgress >= 0.55) {
        part.machined = true;
      }
      if (part.machiningProgress >= 1) {
        part.stage = 'waiting-cnc-unload';
        part.stageTimer = 0;
        state.cncCuttingActive = false;
        state.machinedCount += 1;
        events.partsMachined += 1;
      }
    } else if (part.stage === 'waiting-cnc-unload') {
      state.cncCuttingActive = false;
      state.cncSpindlePlunge01 = Math.max(0, state.cncSpindlePlunge01 - dt * 3.2);
      state.cncSpindleRpm = Math.max(1800, state.cncSpindleRpm - dt * 8000);
    } else if (part.stage === 'outbound-conveyor') {
      if (!conveyorHalted) {
        part.pos.x += beltSpeed * dt;
        if (part.pos.x >= FACTORY_LAYOUT.visionArchX - 0.34) {
          part.stage = 'vision-inspecting';
          part.stageTimer = 0;
          // Assign defect if queued or under severe mechanical/thermal faults
          if (!part.isDefective) {
            if (state.pendingDefectQueue > 0) {
              part.isDefective = true;
              part.defectType = 'MICRO-CRACK';
              state.pendingDefectQueue -= 1;
            } else if (
              (faults['bearing-crack'] || faults['spindle-overheat']) &&
              part.id % 3 === 0
            ) {
              part.isDefective = true;
              part.defectType = 'CHAMFER-BURR';
            }
          }
        }
      }
    } else if (part.stage === 'vision-inspecting') {
      visionCurrentlyScanning = true;
      if (!conveyorHalted) {
        part.pos.x += beltSpeed * 0.82 * dt;
      }
      const scanProgress = Math.min(
        1,
        Math.max(0, (part.pos.x - (FACTORY_LAYOUT.visionArchX - 0.34)) / 0.68),
      );

      if (!part.inspected && part.pos.x >= FACTORY_LAYOUT.visionArchX) {
        part.inspected = true;
        const passed = !part.isDefective;
        state.visionLastPass = passed;
        state.visionFlashTimer = 1.15;

        if (passed) {
          state.passedCount += 1;
        } else {
          state.rejectedCount += 1;
          events.partsRejected += 1;
        }
        events.qaResults.push({ serial: part.serial, passed });

        state.latestVisionFrame = {
          serial: part.serial,
          verdict: passed ? 'PASS' : 'DEFECT',
          confidencePct: passed ? 99.4 : 96.8,
          defectLabel: passed
            ? 'TOLERANCE +/-0.012MM OK'
            : `DEFECT: ${part.defectType}`,
          scanProgress01: 1,
          bbox: passed
            ? { x: 0.24, y: 0.28, w: 0.52, h: 0.44 }
            : { x: 0.38, y: 0.32, w: 0.34, h: 0.32 },
          timestampSec: state.timeSec,
          pistonArmed: !passed,
        };
      } else if (!part.inspected) {
        state.latestVisionFrame = {
          ...state.latestVisionFrame,
          serial: part.serial,
          verdict: 'SCANNING',
          scanProgress01: scanProgress,
          timestampSec: state.timeSec,
        };
      }

      if (part.pos.x >= FACTORY_LAYOUT.visionArchX + 0.36) {
        if (part.isDefective) {
          part.stage = 'reject-approaching';
        } else {
          part.stage = 'reject-approaching'; // glides smoothly past retracted pusher if not defective
        }
        part.stageTimer = 0;
      }
    } else if (part.stage === 'reject-approaching') {
      if (!conveyorHalted) {
        part.pos.x += beltSpeed * dt;
      }

      if (part.isDefective && part.pos.x >= FACTORY_LAYOUT.rejectPusherX - 0.05) {
        // FIRE MECHANICAL RED PNEUMATIC REJECT PISTON!
        part.stage = 'reject-ejected';
        part.stageTimer = 0;
        part.vel = { x: 0.28, y: 0.45, z: -2.45 };
        state.rejectPistonActiveTimer = 0.46;
        state.latestVisionFrame = {
          ...state.latestVisionFrame,
          pistonArmed: true,
        };
      } else if (!part.isDefective && part.pos.x >= FACTORY_LAYOUT.outboundPalletX - 0.1) {
        // Arrived safely onto Outbound Pallet Buffer
        const slot = state.palletCount % 8;
        state.palletCount += 1;
        // Clear oldest stacked parts when a full 8-part shipping pallet is dispatched
        if (state.palletCount > 8) {
          const onPallet = state.workpieces.filter((w) => w.stage === 'pallet-outbound');
          if (onPallet.length >= 8) {
            onPallet.sort((a, b) => a.id - b.id);
            const dropIds = new Set(onPallet.slice(0, 4).map((w) => w.id));
            for (const w of state.workpieces) {
              if (dropIds.has(w.id)) w.stageTimer = 9999;
            }
          }
        }
        part.stage = 'pallet-outbound';
        part.palletSlot = slot;
        part.pos = getPalletSlotPosition(slot);
        part.stageTimer = 0;
      }
    } else if (part.stage === 'reject-ejected') {
      // Ballistic slide down inclined scrap chute into steel Scrap Reject Bin
      part.vel.y -= 6.8 * dt;
      part.pos.x += part.vel.x * dt;
      part.pos.y += part.vel.y * dt;
      part.pos.z += part.vel.z * dt;
      part.rotX -= dt * 4.4;
      part.rotZ += dt * 2.1;

      // Chute slide plane constraint between z=1.15 and z=0.32
      if (part.pos.z > 0.34 && part.pos.z < 1.25) {
        const chuteT = (1.25 - part.pos.z) / (1.25 - 0.34);
        const chuteY = 0.78 - chuteT * 0.42;
        if (part.pos.y < chuteY) {
          part.pos.y = chuteY;
          part.vel.y = Math.max(-0.2, part.vel.y * -0.2);
        }
      }

      if (part.pos.z <= FACTORY_LAYOUT.scrapBinPos.z + 0.14 || part.pos.y <= 0.24) {
        part.stage = 'scrap-bin';
        part.stageTimer = 0;
        state.scrapBinCount += 1;
        const binSlot = (state.scrapBinCount - 1) % 6;
        part.pos = {
          x: FACTORY_LAYOUT.scrapBinPos.x + ((binSlot % 3) - 1) * 0.18,
          y: 0.22 + Math.floor(binSlot / 3) * 0.11,
          z: FACTORY_LAYOUT.scrapBinPos.z + (binSlot % 2 === 0 ? -0.1 : 0.1),
        };
        part.rotX = 0.28 * ((binSlot % 3) - 1);
        part.rotZ = 0.22 * (binSlot % 2 === 0 ? 1 : -1);
      }
    }
  }

  // Prune old dispatched pallet / overflow scrap parts cleanly
  state.workpieces = state.workpieces.filter((p) => {
    if (p.stage === 'pallet-outbound' && p.stageTimer > 900) return false;
    if (p.stage === 'scrap-bin') {
      const scrapList = state.workpieces.filter((w) => w.stage === 'scrap-bin');
      if (scrapList.length > 6 && p.id === Math.min(...scrapList.map((w) => w.id))) {
        return false;
      }
    }
    return true;
  });

  state.visionScanActive = visionCurrentlyScanning;
  if (state.visionFlashTimer > 0) {
    state.visionFlashTimer = Math.max(0, state.visionFlashTimer - dt);
  }

  // Pneumatic Reject Piston crisp extension/retraction profile
  if (state.rejectPistonActiveTimer > 0) {
    state.rejectPistonActiveTimer = Math.max(0, state.rejectPistonActiveTimer - dt);
    const phase = 1 - state.rejectPistonActiveTimer / 0.46;
    state.rejectPistonExtension01 = phase < 0.35 ? phase / 0.35 : Math.max(0, 1 - (phase - 0.35) / 0.65);
  } else {
    state.rejectPistonExtension01 = Math.max(0, state.rejectPistonExtension01 - dt * 5);
  }

  // If no part is currently machining, retract spindle gently
  if (!state.workpieces.some((p) => p.stage === 'cnc-machining')) {
    state.cncCuttingActive = false;
    state.cncSpindlePlunge01 = Math.max(0, state.cncSpindlePlunge01 - dt * 2.5);
  }

  // 3. STEP 6-AXIS KR-60 ROBOT REAL IK PICK-AND-PLACE STATE MACHINE
  if (controls.externalRobotOverride && controls.externalAngles) {
    state.robotAngles = { ...controls.externalAngles };
  } else if (state.robotPhase === 'command-ik-hold' && state.commandIkTarget) {
    state.robotPhaseTimer += dt;
    const dur = 0.65;
    state.robotAngles = lerpJoints(
      state.robotStartAngles,
      state.robotTargetAngles,
      Math.min(1, state.robotPhaseTimer / dur),
    );
  } else {
    state.robotPhaseTimer += dt * speedFactor;

    const waitingUnload = state.workpieces.find((p) => p.stage === 'waiting-cnc-unload');
    const waitingPickup = state.workpieces.find((p) => p.stage === 'waiting-pickup');
    const cncOccupied = state.workpieces.some(
      (p) => p.stage === 'cnc-machining' || p.stage === 'waiting-cnc-unload',
    );
    const outboundDropBusy = state.workpieces.some(
      (p) =>
        p.stage === 'outbound-conveyor' &&
        Math.abs(p.pos.x - FACTORY_LAYOUT.conveyorOutboundDropX) < 0.55,
    );

    if (state.robotPhase === 'idle-ready' || state.robotPhase === 'retract-wait-cnc') {
      const targetHome =
        state.robotPhase === 'retract-wait-cnc' ? ROBOT_POSES.cncStandby : ROBOT_POSES.readyHome;
      state.robotAngles = lerpJoints(
        state.robotStartAngles,
        targetHome,
        Math.min(1, state.robotPhaseTimer / 0.6),
      );

      // Priority 1: Unload finished machined bracket from CNC chuck -> outbound conveyor
      if (waitingUnload && !outboundDropBusy) {
        transitionRobotPhase(state, 'cnc-pick-approach', ROBOT_POSES.cncHover);
      } else if (!cncOccupied && waitingPickup && !conveyorHalted) {
        // Priority 2: Pick waiting raw billet from conveyor -> CNC chuck
        transitionRobotPhase(state, 'pick-approach', ROBOT_POSES.pickHover);
      }
    } else if (state.robotPhase === 'pick-approach') {
      const dur = 0.72;
      state.robotAngles = lerpJoints(state.robotStartAngles, state.robotTargetAngles, state.robotPhaseTimer / dur);
      if (state.robotPhaseTimer >= dur) {
        transitionRobotPhase(state, 'pick-clamp', ROBOT_POSES.pickClamp);
      }
    } else if (state.robotPhase === 'pick-clamp') {
      const dur = 0.48;
      state.robotAngles = lerpJoints(state.robotStartAngles, state.robotTargetAngles, state.robotPhaseTimer / dur);
      if (state.robotPhaseTimer >= dur) {
        if (waitingPickup) {
          waitingPickup.stage = 'robot-to-cnc';
          waitingPickup.stageTimer = 0;
          state.carriedPartId = waitingPickup.id;
        }
        transitionRobotPhase(state, 'carry-to-cnc', ROBOT_POSES.cncHover);
      }
    } else if (state.robotPhase === 'carry-to-cnc') {
      const dur = 1.05;
      // Smooth lifted transit curve via intermediate waypoint so arm arcs cleanly over cell
      const u = Math.min(1, state.robotPhaseTimer / dur);
      if (u < 0.45) {
        state.robotAngles = lerpJoints(state.robotStartAngles, ROBOT_POSES.transitMid, u / 0.45);
      } else {
        state.robotAngles = lerpJoints(ROBOT_POSES.transitMid, state.robotTargetAngles, (u - 0.45) / 0.55);
      }
      if (state.robotPhaseTimer >= dur) {
        transitionRobotPhase(state, 'cnc-release', ROBOT_POSES.cncPlace);
      }
    } else if (state.robotPhase === 'cnc-release') {
      const dur = 0.46;
      state.robotAngles = lerpJoints(state.robotStartAngles, state.robotTargetAngles, state.robotPhaseTimer / dur);
      if (state.robotPhaseTimer >= dur) {
        const carried = state.workpieces.find((p) => p.id === state.carriedPartId);
        if (carried) {
          carried.stage = 'cnc-machining';
          carried.stageTimer = 0;
          carried.pos = { ...FACTORY_LAYOUT.cncChuckPos };
          carried.rotX = 0;
          carried.rotY = 0;
          carried.rotZ = 0;
          state.cncPartId = carried.id;
        }
        state.carriedPartId = null;
        transitionRobotPhase(state, 'retract-wait-cnc', ROBOT_POSES.cncStandby);
      }
    } else if (state.robotPhase === 'cnc-pick-approach') {
      const dur = 0.62;
      state.robotAngles = lerpJoints(state.robotStartAngles, state.robotTargetAngles, state.robotPhaseTimer / dur);
      if (state.robotPhaseTimer >= dur) {
        transitionRobotPhase(state, 'cnc-pick-clamp', ROBOT_POSES.cncPickClamp);
      }
    } else if (state.robotPhase === 'cnc-pick-clamp') {
      const dur = 0.46;
      state.robotAngles = lerpJoints(state.robotStartAngles, state.robotTargetAngles, state.robotPhaseTimer / dur);
      if (state.robotPhaseTimer >= dur) {
        if (waitingUnload) {
          waitingUnload.stage = 'robot-to-outbound';
          waitingUnload.stageTimer = 0;
          state.carriedPartId = waitingUnload.id;
          state.cncPartId = null;
        }
        transitionRobotPhase(state, 'carry-to-outbound', ROBOT_POSES.outboundHover);
      }
    } else if (state.robotPhase === 'carry-to-outbound') {
      const dur = 0.98;
      const u = Math.min(1, state.robotPhaseTimer / dur);
      if (u < 0.45) {
        state.robotAngles = lerpJoints(state.robotStartAngles, ROBOT_POSES.transitMid, u / 0.45);
      } else {
        state.robotAngles = lerpJoints(ROBOT_POSES.transitMid, state.robotTargetAngles, (u - 0.45) / 0.55);
      }
      if (state.robotPhaseTimer >= dur) {
        transitionRobotPhase(state, 'outbound-release', ROBOT_POSES.outboundRelease);
      }
    } else if (state.robotPhase === 'outbound-release') {
      const dur = 0.44;
      state.robotAngles = lerpJoints(state.robotStartAngles, state.robotTargetAngles, state.robotPhaseTimer / dur);
      if (state.robotPhaseTimer >= dur) {
        const carried = state.workpieces.find((p) => p.id === state.carriedPartId);
        if (carried) {
          carried.stage = 'outbound-conveyor';
          carried.stageTimer = 0;
          carried.pos = {
            x: FACTORY_LAYOUT.conveyorOutboundDropX,
            y: FACTORY_LAYOUT.conveyorY,
            z: FACTORY_LAYOUT.conveyorZ,
          };
          carried.rotX = 0;
          carried.rotY = 0;
          carried.rotZ = 0;
        }
        state.carriedPartId = null;
        transitionRobotPhase(state, 'idle-ready', ROBOT_POSES.readyHome);
      }
    }
  }

  // Keep carried workpiece world coordinates locked 1:1 to real FK end-effector tip
  if (state.carriedPartId !== null) {
    const carried = state.workpieces.find((p) => p.id === state.carriedPartId);
    if (carried) {
      const fk = computeForwardKinematics(state.robotAngles, 18);
      carried.pos = robotMmToWorld(fk.endEffectorMm);
      carried.rotY = (state.robotAngles.j1 * Math.PI) / 180;
    }
  }

  // 4. STEP AUTONOMOUS AGV FLEET ALONG LIVE A* PATHS WITH MUTUAL COLLISION AVOIDANCE
  const agvSpeedScale = faults['grid-sag'] ? 0.58 : conveyorHalted ? 0.72 : 1.0;

  for (let i = 0; i < state.agvs.length; i += 1) {
    const agv = state.agvs[i];
    const other = state.agvs[1 - i];

    if (agv.status === 'blocked' || agv.worldPath.length === 0) {
      agv.speedMps = 0;
      continue;
    }

    const targetPt = agv.worldPath[Math.min(agv.pathIndex, agv.worldPath.length - 1)];
    const dx = targetPt.x - agv.pos.x;
    const dz = targetPt.z - agv.pos.z;
    const distToPt = Math.hypot(dx, dz);

    // Dynamic mutual collision yield bubble (AGV-02 politely yields to AGV-01 if closer than 1.65m)
    const distBetween = Math.hypot(agv.pos.x - other.pos.x, agv.pos.z - other.pos.z);
    const desiredYaw = Math.atan2(-dz, dx);
    const headingToOther =
      dx * (other.pos.x - agv.pos.x) + dz * (other.pos.z - agv.pos.z) > 0;

    if (distBetween < 1.65 && headingToOther && i === 1) {
      agv.status = 'yielding';
      agv.speedMps = 0;
      continue;
    }

    agv.status = 'navigating';
    const baseSpeed = i === 0 ? 1.52 : 1.38;
    const moveSpeed = baseSpeed * agvSpeedScale;
    agv.speedMps = Math.round(moveSpeed * 100) / 100;

    // Smooth shortest-arc yaw turn
    let yawDiff = desiredYaw - agv.yawRad;
    while (yawDiff > Math.PI) yawDiff -= Math.PI * 2;
    while (yawDiff < -Math.PI) yawDiff += Math.PI * 2;
    agv.yawRad += yawDiff * Math.min(1, dt * 8.5);

    const stepDist = moveSpeed * dt;
    if (distToPt <= stepDist + 0.04) {
      agv.pos.x = targetPt.x;
      agv.pos.z = targetPt.z;
      agv.distanceTraveledM += distToPt;
      agv.pathIndex += 1;

      if (agv.pathIndex >= agv.worldPath.length) {
        agv.waypointIndex = (agv.waypointIndex + 1) % agv.waypoints.length;
        const startCell = worldToGrid(agv.pos.x, agv.pos.z, state.gridConfig) ?? agv.waypoints[0];
        const nextGoal = agv.waypoints[agv.waypointIndex];
        const replan = findAStarPath(startCell, nextGoal, state.obstacles, state.gridConfig);
        agv.nodesExplored = replan.nodesExplored;
        agv.replanMs = replan.replanMs;
        if (replan.reachable && replan.worldPath.length > 0) {
          agv.path = replan.path;
          agv.worldPath = replan.worldPath;
          agv.pathIndex = Math.min(1, replan.worldPath.length - 1);
        } else {
          agv.status = 'blocked';
          agv.path = [];
          agv.worldPath = [];
        }
      }
    } else if (distToPt > 1e-5) {
      agv.pos.x += (dx / distToPt) * stepDist;
      agv.pos.z += (dz / distToPt) * stepDist;
      agv.distanceTraveledM += stepDist;
    }

    agv.socPct = Math.max(28, Math.round(89 - ((state.timeSec * 0.05 + i * 11) % 24)));
  }

  // Verify zero obstacle collisions (keep exact collision telemetry honest!)
  for (const agv of state.agvs) {
    const cell = worldToGrid(agv.pos.x, agv.pos.z, state.gridConfig);
    if (cell && state.obstacles.has(cellKey(cell.col, cell.row))) {
      state.agvCollisions += 1;
    }
  }

  // 5. STEP BALLISTIC CNC SPARKS & OVERHEAT DARK SMOKE PLUMES
  stepSparkParticles(state.sparks, dt, state.cncCuttingActive, FACTORY_LAYOUT.cncChuckPos, state);

  const smokeActive = faults['spindle-overheat'] || faults['bearing-crack'];
  const smokeOrigin =
    Math.floor(state.timeSec * 12) % 2 === 0
      ? {
          x: FACTORY_LAYOUT.cncChuckPos.x,
          y: FACTORY_LAYOUT.cncChuckPos.y + 0.52,
          z: FACTORY_LAYOUT.cncChuckPos.z,
        }
      : {
          x: FACTORY_LAYOUT.cncHousingPos.x + 0.18,
          y: 2.38,
          z: FACTORY_LAYOUT.cncHousingPos.z + 0.18,
        };
  stepSmokeParticles(state.smoke, dt, smokeActive, smokeOrigin, state);

  return events;
}
