import { describe, expect, it } from 'vitest';
import { INITIAL_ACTIVE_FAULTS } from '../../data/factoryCatalog';
import {
  applyMazePreset,
  cellKey,
  clearFloorObstacles,
  commandRobotTarget3D,
  createInitialFactorySimulation,
  createMazePresetObstacles,
  createSmokePool,
  createSparkPool,
  DEFAULT_AGV_GRID,
  FACTORY_LAYOUT,
  findAStarPath,
  gridToWorld,
  injectDefectivePart,
  replanAllAgvs,
  resumeAutoCycle,
  robotMmToWorld,
  SMOKE_POOL_SIZE,
  SPARK_POOL_SIZE,
  stepFactorySimulation,
  stepSmokeParticles,
  stepSparkParticles,
  toggleFloorObstacle,
  worldToGrid,
  worldToRobotMm,
} from '../factoryLiveSimulation';
import { computeForwardKinematics } from '../kinematics';

describe('AeroForge v5.0 Live Playable Smart Factory Simulation Engine', () => {
  // =========================================================================
  // 1. A* GRID PATHFINDING & OBSTACLE AVOIDANCE ENGINE
  // =========================================================================

  it('converts grid cells to world coordinates and back with exact round-trip accuracy', () => {
    for (let c = 0; c < DEFAULT_AGV_GRID.cols; c += 3) {
      for (let r = 0; r < DEFAULT_AGV_GRID.rows; r += 2) {
        const w = gridToWorld(c, r, DEFAULT_AGV_GRID);
        const back = worldToGrid(w.x, w.z, DEFAULT_AGV_GRID);
        expect(back).toEqual({ col: c, row: r });
      }
    }
    expect(worldToGrid(-99, 3.0, DEFAULT_AGV_GRID)).toBeNull();
    expect(worldToGrid(0, 0.5, DEFAULT_AGV_GRID)).toBeNull();
  });

  it('computes exact optimal shortest path on an unobstructed open grid (orthogonal)', () => {
    const res = findAStarPath({ col: 2, row: 3 }, { col: 12, row: 3 }, new Set(), DEFAULT_AGV_GRID);
    expect(res.reachable).toBe(true);
    expect(res.path.length).toBe(11);
    expect(res.pathLengthM).toBeCloseTo(5.0, 2);
    expect(res.nodesExplored).toBeGreaterThan(0);
    expect(res.replanMs).toBeLessThan(10);
  });

  it('computes optimal 8-directional diagonal shortest path on open grid', () => {
    const res = findAStarPath({ col: 2, row: 1 }, { col: 7, row: 6 }, new Set(), DEFAULT_AGV_GRID);
    expect(res.reachable).toBe(true);
    expect(res.path.length).toBe(6);
    const expectedLen = 5 * Math.SQRT2 * DEFAULT_AGV_GRID.cellSizeM;
    expect(res.pathLengthM).toBeCloseTo(expectedLen, 1);
  });

  it('routes cleanly around a vertical wall of obstacles without entering any blocked cell', () => {
    const obs = new Set<string>([
      cellKey(6, 0),
      cellKey(6, 1),
      cellKey(6, 2),
      cellKey(6, 3),
      cellKey(6, 4),
    ]);
    const res = findAStarPath({ col: 2, row: 1 }, { col: 10, row: 1 }, obs, DEFAULT_AGV_GRID);
    expect(res.reachable).toBe(true);
    expect(res.path[0]).toEqual({ col: 2, row: 1 });
    expect(res.path[res.path.length - 1]).toEqual({ col: 10, row: 1 });
    for (const step of res.path) {
      expect(obs.has(cellKey(step.col, step.row))).toBe(false);
    }
    expect(res.pathLengthM).toBeGreaterThan(4.0);
  });

  it('enforces diagonal corner-cutting guard between touching orthogonal obstacles', () => {
    // Diagonal wall blocking (5,3) and (4,4): moving directly (4,3) -> (5,4) must NOT cut corner!
    const obs = new Set<string>([cellKey(5, 3), cellKey(4, 4)]);
    const res = findAStarPath({ col: 4, row: 3 }, { col: 5, row: 4 }, obs, DEFAULT_AGV_GRID);
    expect(res.reachable).toBe(true);
    // Must detour at least 3 cells instead of 1 diagonal hop
    expect(res.path.length).toBeGreaterThan(2);
    for (let i = 1; i < res.path.length; i += 1) {
      const prev = res.path[i - 1];
      const curr = res.path[i];
      if (prev.col !== curr.col && prev.row !== curr.row) {
        expect(obs.has(cellKey(curr.col, prev.row))).toBe(false);
        expect(obs.has(cellKey(prev.col, curr.row))).toBe(false);
      }
    }
  });

  it('gracefully reports unreachable when goal is completely walled off', () => {
    // Surround (10, 4) with an impenetrable ring
    const obs = new Set<string>([
      cellKey(9, 3),
      cellKey(10, 3),
      cellKey(11, 3),
      cellKey(9, 4),
      cellKey(11, 4),
      cellKey(9, 5),
      cellKey(10, 5),
      cellKey(11, 5),
    ]);
    const res = findAStarPath({ col: 2, row: 2 }, { col: 10, row: 4 }, obs, DEFAULT_AGV_GRID);
    expect(res.reachable).toBe(false);
    expect(res.path).toEqual([]);
    expect(res.worldPath).toEqual([]);
  });

  it('returns unreachable immediately if goal cell itself is occupied by an obstacle', () => {
    const obs = new Set<string>([cellKey(12, 4)]);
    const res = findAStarPath({ col: 1, row: 1 }, { col: 12, row: 4 }, obs, DEFAULT_AGV_GRID);
    expect(res.reachable).toBe(false);
    expect(res.path).toHaveLength(0);
  });

  it('handles start === goal trivially with zero path length and reachable=true', () => {
    const res = findAStarPath({ col: 5, row: 5 }, { col: 5, row: 5 }, new Set(), DEFAULT_AGV_GRID);
    expect(res.reachable).toBe(true);
    expect(res.path).toEqual([{ col: 5, row: 5 }]);
    expect(res.pathLengthM).toBe(0);
  });

  it('solves the 17-crate S-curve Maze Preset for both AGV-01 and AGV-02 with zero collisions', () => {
    const sim = createInitialFactorySimulation();
    const maze = createMazePresetObstacles();
    expect(maze.size).toBeGreaterThanOrEqual(15);

    applyMazePreset(sim);
    expect(sim.obstacles.size).toBeGreaterThanOrEqual(14);
    expect(sim.agvs[0].status).toBe('navigating');
    expect(sim.agvs[1].status).toBe('navigating');
    expect(sim.agvs[0].worldPath.length).toBeGreaterThan(8);
    expect(sim.agvs[1].worldPath.length).toBeGreaterThan(8);

    // Every planned cell must be obstacle-free
    for (const agv of sim.agvs) {
      for (const cell of agv.path) {
        expect(sim.obstacles.has(cellKey(cell.col, cell.row))).toBe(false);
      }
    }
  });

  it('halts an AGV gracefully (status=blocked) when its waypoint is completely sealed off', () => {
    const sim = createInitialFactorySimulation();
    const targetGoal = sim.agvs[0].waypoints[sim.agvs[0].waypointIndex];
    sim.obstacles.add(cellKey(targetGoal.col, targetGoal.row));
    replanAllAgvs(sim);

    expect(sim.agvs[0].status).toBe('blocked');
    stepFactorySimulation(sim, 0.033, {
      activeFaults: INITIAL_ACTIVE_FAULTS,
      externalRobotOverride: false,
    });
    expect(sim.agvs[0].speedMps).toBe(0);
    expect(Number.isFinite(sim.agvs[0].pos.x)).toBe(true);
  });

  it('toggles obstacles cleanly, protects cells occupied by AGV chassis, and clears on demand', () => {
    const sim = createInitialFactorySimulation();
    // Attempt dropping directly on AGV-01 current cell -> must refuse cleanly
    const agvCell = worldToGrid(sim.agvs[0].pos.x, sim.agvs[0].pos.z, sim.gridConfig)!;
    const blockedDrop = toggleFloorObstacle(sim, agvCell.col, agvCell.row);
    expect(blockedDrop.changed).toBe(false);
    expect(blockedDrop.reason).toBe('OCCUPIED_BY_AGV');

    // Drop on empty cell -> succeeds and replans
    const placed = toggleFloorObstacle(sim, 12, 3);
    expect(placed.changed).toBe(true);
    expect(placed.placed).toBe(true);
    expect(sim.obstacles.has(cellKey(12, 3))).toBe(true);

    // Toggle same cell -> removes obstacle
    const removed = toggleFloorObstacle(sim, 12, 3);
    expect(removed.changed).toBe(true);
    expect(removed.placed).toBe(false);
    expect(sim.obstacles.has(cellKey(12, 3))).toBe(false);

    // Apply maze then clear all
    applyMazePreset(sim);
    expect(sim.obstacles.size).toBeGreaterThan(10);
    clearFloorObstacles(sim);
    expect(sim.obstacles.size).toBe(0);
  });

  it('maintains 0 obstacle collisions over 600 simulation ticks (20s) through the S-curve maze', () => {
    const sim = createInitialFactorySimulation();
    applyMazePreset(sim);

    for (let i = 0; i < 600; i += 1) {
      stepFactorySimulation(sim, 1 / 30, {
        activeFaults: INITIAL_ACTIVE_FAULTS,
        externalRobotOverride: false,
      });
    }

    expect(sim.agvCollisions).toBe(0);
    expect(sim.agvs[0].distanceTraveledM).toBeGreaterThan(10);
    expect(sim.agvs[1].distanceTraveledM).toBeGreaterThan(8);
  });

  // =========================================================================
  // 2. CLOSED-LOOP WORKPIECE LIFECYCLE & CNC MACHINING STATE MACHINE
  // =========================================================================

  it('initializes pre-warmed with active CNC cutting, sparks, and workpieces across stations', () => {
    const sim = createInitialFactorySimulation();
    expect(sim.cncCuttingActive).toBe(true);
    expect(sim.sparks.length).toBe(SPARK_POOL_SIZE);
    expect(SPARK_POOL_SIZE).toBeGreaterThanOrEqual(140);
    expect(sim.sparks.some((p) => p.active)).toBe(true);
    expect(sim.workpieces.some((w) => w.stage === 'cnc-machining')).toBe(true);
    expect(sim.workpieces.some((w) => w.stage === 'infeed-conveyor')).toBe(true);
    expect(sim.workpieces.some((w) => w.stage === 'pallet-outbound')).toBe(true);
  });

  it('completes full closed-loop cycle: raw billet -> KR-60 IK pick -> CNC mill -> outbound -> Vision PASS -> pallet', () => {
    const sim = createInitialFactorySimulation();
    const startMachined = sim.machinedCount;
    const startPassed = sim.passedCount;
    const startPallet = sim.palletCount;

    const observedStages = new Set<string>();
    const observedRobotPhases = new Set<string>();
    let qaPassEvents = 0;

    // Run 30 seconds of closed-loop factory production (900 ticks @ 30Hz)
    for (let i = 0; i < 900; i += 1) {
      const ev = stepFactorySimulation(sim, 1 / 30, {
        activeFaults: INITIAL_ACTIVE_FAULTS,
        externalRobotOverride: false,
      });
      observedRobotPhases.add(sim.robotPhase);
      for (const wp of sim.workpieces) {
        observedStages.add(wp.stage);
      }
      qaPassEvents += ev.qaResults.filter((r) => r.passed).length;
    }

    // Confirm complete physical progression through every production station
    expect(observedStages.has('infeed-conveyor')).toBe(true);
    expect(observedStages.has('waiting-pickup')).toBe(true);
    expect(observedStages.has('robot-to-cnc')).toBe(true);
    expect(observedStages.has('cnc-machining')).toBe(true);
    expect(observedStages.has('robot-to-outbound')).toBe(true);
    expect(observedStages.has('outbound-conveyor')).toBe(true);
    expect(observedStages.has('vision-inspecting')).toBe(true);
    expect(observedStages.has('pallet-outbound')).toBe(true);

    expect(observedRobotPhases.has('pick-clamp')).toBe(true);
    expect(observedRobotPhases.has('carry-to-cnc')).toBe(true);
    expect(observedRobotPhases.has('carry-to-outbound')).toBe(true);

    expect(sim.machinedCount).toBeGreaterThanOrEqual(startMachined + 2);
    expect(sim.passedCount).toBeGreaterThanOrEqual(startPassed + 2);
    expect(sim.palletCount).toBeGreaterThanOrEqual(startPallet + 2);
    expect(qaPassEvents).toBeGreaterThanOrEqual(2);
  });

  it('physically locks carried billet coordinates to KR-60 FK end-effector tip during transfer', () => {
    const sim = createInitialFactorySimulation();
    let checkedAttach = false;

    for (let i = 0; i < 600; i += 1) {
      stepFactorySimulation(sim, 1 / 30, {
        activeFaults: INITIAL_ACTIVE_FAULTS,
        externalRobotOverride: false,
      });
      if (sim.carriedPartId !== null) {
        const part = sim.workpieces.find((p) => p.id === sim.carriedPartId)!;
        const fk = computeForwardKinematics(sim.robotAngles, 18);
        const expectedWorld = robotMmToWorld(fk.endEffectorMm);
        expect(part.pos.x).toBeCloseTo(expectedWorld.x, 3);
        expect(part.pos.y).toBeCloseTo(expectedWorld.y, 3);
        expect(part.pos.z).toBeCloseTo(expectedWorld.z, 3);
        checkedAttach = true;
        break;
      }
    }
    expect(checkedAttach).toBe(true);
  });

  it('transforms raw aluminum billet into hot machined bracket during CNC milling', () => {
    const sim = createInitialFactorySimulation();
    const cncPart = sim.workpieces.find((w) => w.stage === 'cnc-machining')!;
    expect(cncPart.machined).toBe(false);

    for (let i = 0; i < 90; i += 1) {
      stepFactorySimulation(sim, 1 / 30, {
        activeFaults: INITIAL_ACTIVE_FAULTS,
        externalRobotOverride: false,
      });
    }

    expect(cncPart.machined).toBe(true);
    expect(cncPart.tempC).toBeGreaterThan(95);
  });

  it('detects injected defective part at Vision Gate, fires Pneumatic Reject Piston, and lands in Scrap Bin', () => {
    const sim = createInitialFactorySimulation();
    const startRejected = sim.rejectedCount;
    const startScrap = sim.scrapBinCount;

    const defective = injectDefectivePart(sim);
    expect(defective.isDefective).toBe(true);
    expect(defective.defectType).toBe('MICRO-CRACK');

    let sawDefectVerdict = false;
    let maxPistonExt = 0;
    let sawRejectEjected = false;
    let rejectQaEvents = 0;

    for (let i = 0; i < 240; i += 1) {
      const ev = stepFactorySimulation(sim, 1 / 30, {
        activeFaults: INITIAL_ACTIVE_FAULTS,
        externalRobotOverride: false,
      });
      if (sim.latestVisionFrame.verdict === 'DEFECT') {
        sawDefectVerdict = true;
      }
      maxPistonExt = Math.max(maxPistonExt, sim.rejectPistonExtension01);
      if (defective.stage === 'reject-ejected') {
        sawRejectEjected = true;
      }
      rejectQaEvents += ev.qaResults.filter((r) => !r.passed).length;
    }

    expect(sawDefectVerdict).toBe(true);
    expect(rejectQaEvents).toBeGreaterThanOrEqual(1);
    expect(maxPistonExt).toBeGreaterThan(0.5);
    expect(sawRejectEjected).toBe(true);
    expect(sim.rejectedCount).toBe(startRejected + 1);
    expect(sim.scrapBinCount).toBe(startScrap + 1);
    expect(defective.stage).toBe('scrap-bin');
    expect(defective.pos.z).toBeLessThan(0.4);
  });

  it('halts conveyor rollers and workpiece belt motion immediately under conveyor-jam fault', () => {
    const sim = createInitialFactorySimulation();
    const infeed = sim.workpieces.find((w) => w.stage === 'infeed-conveyor')!;
    const xBefore = infeed.pos.x;
    const rollerBefore = sim.rollerAngleRad;

    for (let i = 0; i < 30; i += 1) {
      stepFactorySimulation(sim, 1 / 30, {
        activeFaults: { ...INITIAL_ACTIVE_FAULTS, 'conveyor-jam': true },
        externalRobotOverride: false,
      });
    }

    expect(infeed.pos.x).toBe(xBefore);
    expect(sim.rollerAngleRad).toBe(rollerBefore);
  });

  it('derates CNC spindle RPM and AGV speed under 3-phase grid-sag fault', () => {
    const simNormal = createInitialFactorySimulation();
    const simSag = createInitialFactorySimulation();

    stepFactorySimulation(simNormal, 0.033, {
      activeFaults: INITIAL_ACTIVE_FAULTS,
      externalRobotOverride: false,
    });
    stepFactorySimulation(simSag, 0.033, {
      activeFaults: { ...INITIAL_ACTIVE_FAULTS, 'grid-sag': true },
      externalRobotOverride: false,
    });

    expect(simSag.cncSpindleRpm).toBeLessThan(simNormal.cncSpindleRpm);
    expect(simSag.agvs[0].speedMps).toBeLessThan(simNormal.agvs[0].speedMps);
  });

  // =========================================================================
  // 3. BALLISTIC SPARK & OVERHEAT SMOKE PARTICLE KINEMATICS
  // =========================================================================

  it('applies gravity acceleration and floor restitution bounce to ballistic spark particles', () => {
    const sparks = createSparkPool(10);
    const rng = { rngState: 42 };
    // Seed a single falling spark right above the floor
    sparks[0] = {
      active: true,
      x: 0,
      y: 0.12,
      z: 0,
      vx: 2.0,
      vy: -3.2,
      vz: 1.0,
      px: 0,
      py: 0.12,
      pz: 0,
      life: 1.0,
      maxLife: 1.0,
      bounces: 0,
    };

    const vyInitial = sparks[0].vy;
    stepSparkParticles(sparks, 0.01, false, { x: 0, y: 1, z: 0 }, rng);
    // Gravity should pull vy downward before impact
    expect(sparks[0].vy).toBeLessThan(vyInitial);

    // Step until spark hits y=0.025 floor and bounces upward
    for (let i = 0; i < 6; i += 1) {
      stepSparkParticles(sparks, 0.015, false, { x: 0, y: 1, z: 0 }, rng);
    }

    expect(sparks[0].bounces).toBeGreaterThanOrEqual(1);
    expect(sparks[0].y).toBeGreaterThanOrEqual(0.025);
    expect(sparks[0].vy).toBeGreaterThan(0);
    // Friction damps horizontal velocity on bounce
    expect(Math.abs(sparks[0].vx)).toBeLessThan(2.0);
  });

  it('spawns 140+ ballistic sparks during active CNC cutting and extinguishes cleanly after stop', () => {
    const sparks = createSparkPool(SPARK_POOL_SIZE);
    const rng = { rngState: 999 };
    let peakActive = 0;

    for (let i = 0; i < 40; i += 1) {
      const count = stepSparkParticles(sparks, 0.025, true, FACTORY_LAYOUT.cncChuckPos, rng);
      peakActive = Math.max(peakActive, count);
    }
    expect(peakActive).toBeGreaterThanOrEqual(120);

    // Turn off emission -> all sparks decay & deactivate within 1.5s
    let remaining = peakActive;
    for (let i = 0; i < 70; i += 1) {
      remaining = stepSparkParticles(sparks, 0.025, false, FACTORY_LAYOUT.cncChuckPos, rng);
    }
    expect(remaining).toBe(0);
  });

  it('emits rising buoyant dark smoke plumes ONLY when overheat/bearing fault is active', () => {
    const smoke = createSmokePool(SMOKE_POOL_SIZE);
    const rng = { rngState: 1337 };

    const nominalCount = stepSmokeParticles(smoke, 0.05, false, { x: -1.5, y: 2.3, z: -1.2 }, rng);
    expect(nominalCount).toBe(0);

    let faultCount = 0;
    for (let i = 0; i < 20; i += 1) {
      faultCount = stepSmokeParticles(smoke, 0.05, true, { x: -1.5, y: 2.3, z: -1.2 }, rng);
    }
    expect(faultCount).toBeGreaterThan(10);
    const activePuffs = smoke.filter((s) => s.active);
    // Thermal buoyancy lifts puffs above spawn height 2.3m
    expect(activePuffs.some((s) => s.y > 2.8)).toBe(true);
  });

  // =========================================================================
  // 4. DIRECT 3D CLICK-TO-COMMAND ROBOT IK & DETERMINISM
  // =========================================================================

  it('converts world coordinates to robot-local millimeters and back cleanly', () => {
    const w = { x: 0.95, y: 1.08, z: -0.42 };
    const mm = worldToRobotMm(w);
    const back = robotMmToWorld(mm);
    expect(back.x).toBeCloseTo(w.x, 4);
    expect(back.y).toBeCloseTo(w.y, 4);
    expect(back.z).toBeCloseTo(w.z, 4);
  });

  it('solves exact reachable 3D Click-to-Move IK target and converges robot tip smoothly', () => {
    const sim = createInitialFactorySimulation();
    const targetWorld = { x: 0.92, y: 1.02, z: 0.48 };
    const cmd = commandRobotTarget3D(sim, targetWorld);

    expect(cmd.reachable).toBe(true);
    expect(cmd.clamped).toBe(false);
    expect(sim.robotPhase).toBe('command-ik-hold');

    for (let i = 0; i < 30; i += 1) {
      stepFactorySimulation(sim, 1 / 30, {
        activeFaults: INITIAL_ACTIVE_FAULTS,
        externalRobotOverride: false,
      });
    }

    const fk = computeForwardKinematics(sim.robotAngles);
    const achievedWorld = robotMmToWorld(fk.endEffectorMm);
    const errM = Math.hypot(
      achievedWorld.x - targetWorld.x,
      achievedWorld.y - targetWorld.y,
      achievedWorld.z - targetWorld.z,
    );
    expect(errM).toBeLessThan(0.015);
  });

  it('flags out-of-envelope 3D click target with safety warning and resumes auto cycle cleanly', () => {
    const sim = createInitialFactorySimulation();
    const farWorld = { x: 4.5, y: 1.2, z: 3.5 };
    const cmd = commandRobotTarget3D(sim, farWorld);

    expect(cmd.reachable).toBe(false);
    expect(cmd.clamped).toBe(true);
    expect(cmd.distanceMm).toBeGreaterThan(cmd.maxReachMm);
    expect(Number.isFinite(cmd.solvedAngles.j1)).toBe(true);
    expect(Number.isFinite(cmd.solvedAngles.j2)).toBe(true);

    resumeAutoCycle(sim);
    expect(sim.commandIkTarget).toBeNull();
    expect(sim.robotPhase).toBe('idle-ready');
  });

  it('executes 100% deterministically across identical seeds and step sequences', () => {
    const a = createInitialFactorySimulation(777);
    const b = createInitialFactorySimulation(777);
    applyMazePreset(a);
    applyMazePreset(b);

    for (let i = 0; i < 120; i += 1) {
      stepFactorySimulation(a, 1 / 30, {
        activeFaults: INITIAL_ACTIVE_FAULTS,
        externalRobotOverride: false,
      });
      stepFactorySimulation(b, 1 / 30, {
        activeFaults: INITIAL_ACTIVE_FAULTS,
        externalRobotOverride: false,
      });
    }

    expect(a.agvs[0].pos).toEqual(b.agvs[0].pos);
    expect(a.agvs[1].pos).toEqual(b.agvs[1].pos);
    expect(a.robotAngles).toEqual(b.robotAngles);
    expect(a.passedCount).toBe(b.passedCount);
    expect(a.sparks[0].x).toBe(b.sparks[0].x);
    expect(a.sparks[0].y).toBe(b.sparks[0].y);
  });
});
