import { describe, expect, it } from 'vitest';
import { IK_TARGET_PRESETS } from '../../data/factoryCatalog';
import {
  clampJointAngles,
  computeForwardKinematics,
  HOME_JOINT_ANGLES,
  JOINT_LIMITS_DEG,
  ROBOT_GEOMETRY_MM,
  sampleAutoCycle,
  solveInverseKinematics,
} from '../kinematics';

describe('6-Axis CNC Robotic Arm Kinematics Engine (FK / IK)', () => {
  it('computes exact home L-pose coordinates at zero angles', () => {
    const fk = computeForwardKinematics(HOME_JOINT_ANGLES);
    const expectedX =
      ROBOT_GEOMETRY_MM.shoulderOffsetA1 +
      ROBOT_GEOMETRY_MM.forearmL3 +
      ROBOT_GEOMETRY_MM.wristToolL4;
    const expectedY =
      ROBOT_GEOMETRY_MM.baseHeightD1 + ROBOT_GEOMETRY_MM.upperArmL2;

    expect(fk.endEffectorMm.x).toBeCloseTo(expectedX, 1);
    expect(fk.endEffectorMm.y).toBeCloseTo(expectedY, 1);
    expect(fk.endEffectorMm.z).toBeCloseTo(0, 1);
    expect(fk.withinEnvelope).toBe(true);
  });

  it('rotates end-effector cleanly onto -Z when J1 = +90 deg', () => {
    const fk = computeForwardKinematics({ ...HOME_JOINT_ANGLES, j1: 90 });
    expect(fk.endEffectorMm.x).toBeCloseTo(0, 1);
    expect(fk.endEffectorMm.z).toBeCloseTo(-1040, 1);
    expect(fk.endEffectorMm.y).toBeCloseTo(1240, 1);
  });

  it('rotates end-effector cleanly onto +Z when J1 = -90 deg', () => {
    const fk = computeForwardKinematics({ ...HOME_JOINT_ANGLES, j1: -90 });
    expect(fk.endEffectorMm.x).toBeCloseTo(0, 1);
    expect(fk.endEffectorMm.z).toBeCloseTo(1040, 1);
  });

  it('rotates end-effector behind base onto -X when J1 = 170 deg', () => {
    const fk = computeForwardKinematics({ ...HOME_JOINT_ANGLES, j1: 170 });
    expect(fk.endEffectorMm.x).toBeLessThan(-1000);
    expect(fk.horizontalReachMm).toBeCloseTo(1040, 1);
  });

  it('extends forward reach when shoulder pitches forward (J2 > 0)', () => {
    const home = computeForwardKinematics(HOME_JOINT_ANGLES);
    const leaned = computeForwardKinematics({ ...HOME_JOINT_ANGLES, j2: 30 });
    expect(leaned.elbowMm.x).toBeGreaterThan(home.elbowMm.x);
    expect(leaned.elbowMm.y).toBeLessThan(home.elbowMm.y);
  });

  it('lowers wrist elevation when J3 bends downward (+45 deg)', () => {
    const home = computeForwardKinematics(HOME_JOINT_ANGLES);
    const bent = computeForwardKinematics({ ...HOME_JOINT_ANGLES, j3: 45 });
    expect(bent.wristMm.y).toBeLessThan(home.wristMm.y);
  });

  it('raises wrist elevation when J3 extends upward (-45 deg)', () => {
    const home = computeForwardKinematics(HOME_JOINT_ANGLES);
    const raised = computeForwardKinematics({ ...HOME_JOINT_ANGLES, j3: -45 });
    expect(raised.wristMm.y).toBeGreaterThan(home.wristMm.y);
  });

  it('orients tool flange downward when J4 = +90 deg from horizontal forearm', () => {
    const fk = computeForwardKinematics({ ...HOME_JOINT_ANGLES, j4: 90 });
    expect(fk.endEffectorMm.x).toBeCloseTo(fk.wristMm.x, 1);
    expect(fk.endEffectorMm.y).toBeCloseTo(
      fk.wristMm.y - ROBOT_GEOMETRY_MM.wristToolL4,
      1,
    );
  });

  it('clamps all joint angles to hard mechanical limits', () => {
    const clamped = clampJointAngles({
      j1: 999,
      j2: -999,
      j3: 500,
      j4: -500,
      j5: 720,
      gripper: 250,
    });
    expect(clamped.j1).toBe(JOINT_LIMITS_DEG.j1.max);
    expect(clamped.j2).toBe(JOINT_LIMITS_DEG.j2.min);
    expect(clamped.j3).toBe(JOINT_LIMITS_DEG.j3.max);
    expect(clamped.j4).toBe(JOINT_LIMITS_DEG.j4.min);
    expect(clamped.j5).toBe(JOINT_LIMITS_DEG.j5.max);
    expect(clamped.gripper).toBe(100);
  });

  it('sanitizes NaN and Infinity joint values safely to lower limit', () => {
    const clamped = clampJointAngles({
      j1: Number.NaN,
      j2: Number.POSITIVE_INFINITY,
      j3: Number.NEGATIVE_INFINITY,
      j4: 0,
      j5: 0,
      gripper: -40,
    });
    expect(Number.isFinite(clamped.j1)).toBe(true);
    expect(Number.isFinite(clamped.j2)).toBe(true);
    expect(Number.isFinite(clamped.j3)).toBe(true);
    expect(clamped.gripper).toBe(0);
  });

  it('computes higher J2/J3 gravity torque when payload mass increases', () => {
    const light = computeForwardKinematics({ j1: 0, j2: 28, j3: 15, j4: 40, j5: 0, gripper: 20 }, 5);
    const heavy = computeForwardKinematics({ j1: 0, j2: 28, j3: 15, j4: 40, j5: 0, gripper: 20 }, 50);
    expect(heavy.jointTorquesNm.j2).toBeGreaterThan(light.jointTorquesNm.j2);
    expect(heavy.jointTorquesNm.j3).toBeGreaterThan(light.jointTorquesNm.j3);
    expect(heavy.peakLoadPct).toBeGreaterThanOrEqual(light.peakLoadPct);
  });

  it('bounds peakLoadPct strictly within 0..100%', () => {
    const fk = computeForwardKinematics({ j1: 20, j2: 50, j3: 0, j4: 0, j5: 45, gripper: 10 }, 60);
    expect(fk.peakLoadPct).toBeGreaterThanOrEqual(0);
    expect(fk.peakLoadPct).toBeLessThanOrEqual(100);
  });

  it('solves Inverse Kinematics accurately for Park Home target (< 2mm error)', () => {
    const target = { x: 1040, y: 1240, z: 0 };
    const ik = solveInverseKinematics(target, 90, 0, 75);
    expect(ik.reachable).toBe(true);
    expect(ik.clamped).toBe(false);
    expect(ik.positionErrorMm).toBeLessThan(2);
  });

  it('solves Inverse Kinematics accurately for all 3 IK_TARGET_PRESETS', () => {
    for (const preset of IK_TARGET_PRESETS) {
      const ik = solveInverseKinematics(
        preset.targetMm,
        preset.toolPitchDeg,
        preset.j5Deg,
        preset.gripper,
      );
      expect(ik.reachable).toBe(true);
      expect(ik.positionErrorMm).toBeLessThan(3);
      expect(ik.angles.gripper).toBe(preset.gripper);
      expect(ik.angles.j5).toBe(preset.j5Deg);
    }
  });

  it('solves IK cleanly in negative Z and positive Z quadrants', () => {
    const ikNegZ = solveInverseKinematics({ x: 750, y: 900, z: -480 }, 150, 20, 40);
    const ikPosZ = solveInverseKinematics({ x: 750, y: 900, z: 480 }, 150, -20, 40);

    expect(ikNegZ.reachable).toBe(true);
    expect(ikPosZ.reachable).toBe(true);
    expect(ikNegZ.angles.j1).toBeGreaterThan(0);
    expect(ikPosZ.angles.j1).toBeLessThan(0);
    expect(ikNegZ.positionErrorMm).toBeLessThan(2);
    expect(ikPosZ.positionErrorMm).toBeLessThan(2);
  });

  it('flags out-of-reach targets beyond maximum spherical envelope as clamped', () => {
    const far = solveInverseKinematics({ x: 3200, y: 1800, z: 0 }, 90);
    expect(far.reachable).toBe(false);
    expect(far.clamped).toBe(true);
    expect(far.positionErrorMm).toBeGreaterThan(100);
  });

  it('clamps targets inside the shoulder inner dead-zone safely without NaN', () => {
    const inner = solveInverseKinematics({ x: 160, y: 480, z: 0 }, 90);
    expect(inner.clamped).toBe(true);
    expect(Number.isFinite(inner.angles.j2)).toBe(true);
    expect(Number.isFinite(inner.angles.j3)).toBe(true);
  });

  it('flags floor collision poses as outside safe workspace envelope', () => {
    const lowPose = computeForwardKinematics({ j1: 0, j2: 80, j3: 10, j4: 0, j5: 0, gripper: 50 });
    expect(lowPose.endEffectorMm.y).toBeLessThan(120);
    expect(lowPose.withinEnvelope).toBe(false);
  });

  it('cycles smoothly through pick, transfer, laser weld, and retract stages', () => {
    const sPick = sampleAutoCycle(0.05);
    const sClamp = sampleAutoCycle(0.2);
    const sWeld = sampleAutoCycle(0.6);
    const sRetract = sampleAutoCycle(0.9);

    expect(sPick.stageId).toBe('pick-approach');
    expect(sPick.isWelding).toBe(false);
    expect(sClamp.stageId).toBe('clamp-workpiece');
    expect(sWeld.stageId).toBe('laser-weld');
    expect(sWeld.isWelding).toBe(true);
    expect(sRetract.stageId).toBe('retract-home');
    expect(sRetract.isWelding).toBe(false);
  });

  it('wraps negative and >1 auto-cycle phase values deterministically', () => {
    const a = sampleAutoCycle(0.62);
    const b = sampleAutoCycle(3.62);
    const c = sampleAutoCycle(-0.38);

    expect(b.angles.j1).toBeCloseTo(a.angles.j1, 1);
    expect(c.angles.j1).toBeCloseTo(a.angles.j1, 1);
    expect(b.isWelding).toBe(a.isWelding);
    expect(c.isWelding).toBe(a.isWelding);
  });

  it('maintains valid workspace envelope across 20 sampled points of Auto Cycle', () => {
    for (let i = 0; i < 20; i += 1) {
      const sample = sampleAutoCycle(i / 20);
      const fk = computeForwardKinematics(sample.angles, sample.payloadKg);
      expect(fk.withinEnvelope).toBe(true);
      expect(fk.endEffectorMm.y).toBeGreaterThan(200);
    }
  });
});
