import type {
  AutoCycleSample,
  AutoCycleStageId,
  ForwardKinematicsResult,
  InverseKinematicsResult,
  JointAnglesDeg,
  Point3Dmm,
} from '../types/factory';

/**
 * AEROFORGE KR-60 6-Axis Articulated Industrial CNC Robotic Arm geometry (millimeters).
 * Right-handed Y-up coordinate frame aligned 1:1 with Three.js scene geometry:
 *   +X = conveyor forward axis
 *   +Y = vertical up from factory floor
 *   +Z = lateral aisle axis
 */
export const ROBOT_GEOMETRY_MM = {
  baseHeightD1: 480,
  shoulderOffsetA1: 160,
  upperArmL2: 760,
  forearmL3: 640,
  wristToolL4: 240,
  maxPayloadKg: 60,
} as const;

export const JOINT_LIMITS_DEG = {
  j1: { min: -170, max: 170 },
  j2: { min: -65, max: 85 },
  j3: { min: -120, max: 75 },
  j4: { min: -110, max: 110 },
  j5: { min: -180, max: 180 },
  gripper: { min: 0, max: 100 },
} as const;

export const JOINT_RATED_TORQUE_NM = {
  j1: 420,
  j2: 580,
  j3: 340,
  j4: 120,
  j5: 65,
} as const;

export const HOME_JOINT_ANGLES: JointAnglesDeg = {
  j1: 0,
  j2: 0,
  j3: 0,
  j4: 0,
  j5: 0,
  gripper: 75,
};

const DEG2RAD = Math.PI / 180;
const RAD2DEG = 180 / Math.PI;

export function clampNumber(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

export function clampJointAngles(angles: JointAnglesDeg): JointAnglesDeg {
  return {
    j1: Math.round(clampNumber(angles.j1, JOINT_LIMITS_DEG.j1.min, JOINT_LIMITS_DEG.j1.max) * 100) / 100,
    j2: Math.round(clampNumber(angles.j2, JOINT_LIMITS_DEG.j2.min, JOINT_LIMITS_DEG.j2.max) * 100) / 100,
    j3: Math.round(clampNumber(angles.j3, JOINT_LIMITS_DEG.j3.min, JOINT_LIMITS_DEG.j3.max) * 100) / 100,
    j4: Math.round(clampNumber(angles.j4, JOINT_LIMITS_DEG.j4.min, JOINT_LIMITS_DEG.j4.max) * 100) / 100,
    j5: Math.round(clampNumber(angles.j5, JOINT_LIMITS_DEG.j5.min, JOINT_LIMITS_DEG.j5.max) * 100) / 100,
    gripper: Math.round(clampNumber(angles.gripper, JOINT_LIMITS_DEG.gripper.min, JOINT_LIMITS_DEG.gripper.max)),
  };
}

function roundMm(v: number): number {
  return Math.round(v * 10) / 10;
}

function polarTo3D(r: number, y: number, q1Rad: number): Point3Dmm {
  return {
    x: roundMm(r * Math.cos(q1Rad)),
    y: roundMm(y),
    z: roundMm(-r * Math.sin(q1Rad)),
  };
}

/**
 * Exact analytical Forward Kinematics for the 6-axis articulated CNC robotic arm.
 * Computes joint centers in millimeters, reach envelope compliance, and static + gravity joint torques (Nm).
 */
export function computeForwardKinematics(
  rawAngles: JointAnglesDeg,
  payloadKg = 14,
): ForwardKinematicsResult {
  const angles = clampJointAngles(rawAngles);
  const {
    baseHeightD1: d1,
    shoulderOffsetA1: a1,
    upperArmL2: l2,
    forearmL3: l3,
    wristToolL4: l4,
  } = ROBOT_GEOMETRY_MM;

  const q1 = angles.j1 * DEG2RAD;
  const theta2 = angles.j2 * DEG2RAD;
  // Standard industrial home L-pose: j3=0 places forearm 90 deg forward relative to upper arm
  const phi3 = theta2 + Math.PI / 2 + angles.j3 * DEG2RAD;
  const phi4 = phi3 + angles.j4 * DEG2RAD;

  const rShoulder = a1;
  const yShoulder = d1;

  const rElbow = rShoulder + l2 * Math.sin(theta2);
  const yElbow = yShoulder + l2 * Math.cos(theta2);

  const rWrist = rElbow + l3 * Math.sin(phi3);
  const yWrist = yElbow + l3 * Math.cos(phi3);

  const rTip = rWrist + l4 * Math.sin(phi4);
  const yTip = yWrist + l4 * Math.cos(phi4);

  const shoulderMm = polarTo3D(rShoulder, yShoulder, q1);
  const elbowMm = polarTo3D(rElbow, yElbow, q1);
  const wristMm = polarTo3D(rWrist, yWrist, q1);
  const endEffectorMm = polarTo3D(rTip, yTip, q1);

  const horizontalReachMm = roundMm(Math.hypot(endEffectorMm.x, endEffectorMm.z));
  const totalReachMm = roundMm(
    Math.hypot(rTip - a1, yTip - d1),
  );
  const maxAllowedReach = l2 + l3 + l4 + 1;
  const withinEnvelope =
    endEffectorMm.y >= 120 &&
    totalReachMm <= maxAllowedReach &&
    horizontalReachMm >= 180;

  // Physics-based gravitational static torque model (m * g * horizontal lever arm)
  const g = 9.81;
  const mUpper = 34; // kg
  const mForearm = 24; // kg
  const mWrist = 11; // kg
  const mPayload = clampNumber(payloadKg, 0, ROBOT_GEOMETRY_MM.maxPayloadKg);

  const leverUpperM = (rElbow - rShoulder) * 0.5 / 1000;
  const leverForearmFromShoulderM = ((rElbow + rWrist) * 0.5 - rShoulder) / 1000;
  const leverWristFromShoulderM = (rWrist - rShoulder) / 1000;
  const leverTipFromShoulderM = (rTip - rShoulder) / 1000;

  const leverForearmFromElbowM = (rWrist - rElbow) * 0.5 / 1000;
  const leverTipFromElbowM = (rTip - rElbow) / 1000;
  const leverTipFromWristM = (rTip - rWrist) / 1000;

  const torqueJ2 = Math.abs(
    mUpper * g * leverUpperM +
      mForearm * g * leverForearmFromShoulderM +
      mWrist * g * leverWristFromShoulderM +
      mPayload * g * leverTipFromShoulderM,
  );
  const torqueJ3 = Math.abs(
    mForearm * g * leverForearmFromElbowM +
      mWrist * g * ((rWrist - rElbow) / 1000) +
      mPayload * g * leverTipFromElbowM,
  );
  const torqueJ4 = Math.abs((mWrist * 0.35 + mPayload) * g * leverTipFromWristM);
  // Base rotational inertia proxy + holding brake drag proportional to radial inertia
  const torqueJ1 = Math.abs(18 + (mForearm + mPayload) * 0.45 * Math.pow(horizontalReachMm / 1000, 1.5) * 11);
  const torqueJ5 = Math.abs(4.2 + mPayload * 0.55 * (0.4 + Math.abs(Math.sin(angles.j5 * DEG2RAD)) * 0.6));

  const jointTorquesNm = {
    j1: Math.round(torqueJ1 * 10) / 10,
    j2: Math.round(torqueJ2 * 10) / 10,
    j3: Math.round(torqueJ3 * 10) / 10,
    j4: Math.round(torqueJ4 * 10) / 10,
    j5: Math.round(torqueJ5 * 10) / 10,
  };

  const peakLoadPct = Math.round(
    Math.min(
      100,
      Math.max(
        (jointTorquesNm.j1 / JOINT_RATED_TORQUE_NM.j1) * 100,
        (jointTorquesNm.j2 / JOINT_RATED_TORQUE_NM.j2) * 100,
        (jointTorquesNm.j3 / JOINT_RATED_TORQUE_NM.j3) * 100,
        (jointTorquesNm.j4 / JOINT_RATED_TORQUE_NM.j4) * 100,
        (jointTorquesNm.j5 / JOINT_RATED_TORQUE_NM.j5) * 100,
      ),
    ),
  );

  return {
    shoulderMm,
    elbowMm,
    wristMm,
    endEffectorMm,
    horizontalReachMm,
    totalReachMm,
    withinEnvelope,
    jointTorquesNm,
    peakLoadPct,
  };
}

/**
 * Exact analytical Inverse Kinematics solver (elbow-up industrial configuration).
 * Given a 3D target millimeter coordinate and desired global tool pitch (deg from +Y up),
 * solves J1..J5 and verifies residual position error via Forward Kinematics.
 */
export function solveInverseKinematics(
  targetMm: Point3Dmm,
  toolPitchDeg = 160,
  j5Deg = 0,
  gripper = 30,
): InverseKinematicsResult {
  const {
    baseHeightD1: d1,
    shoulderOffsetA1: a1,
    upperArmL2: l2,
    forearmL3: l3,
    wristToolL4: l4,
  } = ROBOT_GEOMETRY_MM;

  const q1Rad = Math.atan2(-targetMm.z, targetMm.x);
  const j1Raw = q1Rad * RAD2DEG;
  const rTarget = Math.hypot(targetMm.x, targetMm.z);

  const phi4 = toolPitchDeg * DEG2RAD;
  const rWristDesired = rTarget - l4 * Math.sin(phi4);
  const yWristDesired = targetMm.y - l4 * Math.cos(phi4);

  let dr = rWristDesired - a1;
  let dy = yWristDesired - d1;
  let dist = Math.hypot(dr, dy);

  const minReach = Math.abs(l2 - l3) + 25;
  const maxReach = l2 + l3 - 10;

  let clamped = false;
  if (dist > maxReach) {
    const scale = maxReach / dist;
    dr *= scale;
    dy *= scale;
    dist = maxReach;
    clamped = true;
  } else if (dist < minReach) {
    if (dist < 1e-4) {
      dr = minReach;
      dy = 0;
    } else {
      const scale = minReach / dist;
      dr *= scale;
      dy *= scale;
    }
    dist = minReach;
    clamped = true;
  }

  const alpha = Math.atan2(dr, dy);
  const cosGamma = clampNumber(
    (l2 * l2 + dist * dist - l3 * l3) / (2 * l2 * dist),
    -1,
    1,
  );
  const gamma = Math.acos(cosGamma);
  const theta2 = alpha - gamma;

  const cosBeta = clampNumber(
    (l2 * l2 + l3 * l3 - dist * dist) / (2 * l2 * l3),
    -1,
    1,
  );
  const beta = Math.acos(cosBeta);

  // phi3 = theta2 + (PI - beta) = theta2 + PI/2 + j3
  const j2Raw = theta2 * RAD2DEG;
  const j3Raw = 90 - beta * RAD2DEG;
  const phi3 = theta2 + Math.PI / 2 + j3Raw * DEG2RAD;
  const j4Raw = (phi4 - phi3) * RAD2DEG;

  const rawSolved: JointAnglesDeg = {
    j1: j1Raw,
    j2: j2Raw,
    j3: j3Raw,
    j4: j4Raw,
    j5: j5Deg,
    gripper,
  };

  const angles = clampJointAngles(rawSolved);
  const hitJointLimit =
    Math.abs(angles.j1 - j1Raw) > 0.5 ||
    Math.abs(angles.j2 - j2Raw) > 0.5 ||
    Math.abs(angles.j3 - j3Raw) > 0.5 ||
    Math.abs(angles.j4 - j4Raw) > 0.5;

  const fkCheck = computeForwardKinematics(angles);
  const positionErrorMm = roundMm(
    Math.hypot(
      fkCheck.endEffectorMm.x - targetMm.x,
      fkCheck.endEffectorMm.y - targetMm.y,
      fkCheck.endEffectorMm.z - targetMm.z,
    ),
  );

  return {
    angles,
    reachable: !clamped && !hitJointLimit && positionErrorMm <= 5,
    clamped: clamped || hitJointLimit,
    positionErrorMm,
    computedTipMm: fkCheck.endEffectorMm,
  };
}

interface CycleKeyframe {
  t: number;
  stageId: AutoCycleStageId;
  angles: JointAnglesDeg;
  isWelding: boolean;
  payloadKg: number;
}

const AUTO_CYCLE_KEYFRAMES: CycleKeyframe[] = [
  {
    t: 0.0,
    stageId: 'pick-approach',
    angles: { j1: -46, j2: 18, j3: 24, j4: 38, j5: 0, gripper: 82 },
    isWelding: false,
    payloadKg: 4,
  },
  {
    t: 0.16,
    stageId: 'clamp-workpiece',
    angles: { j1: -48, j2: 34, j3: 36, j4: 20, j5: 15, gripper: 18 },
    isWelding: false,
    payloadKg: 18,
  },
  {
    t: 0.34,
    stageId: 'transfer-jig',
    angles: { j1: -10, j2: 8, j3: 6, j4: 58, j5: -10, gripper: 18 },
    isWelding: false,
    payloadKg: 18,
  },
  {
    t: 0.50,
    stageId: 'laser-weld',
    angles: { j1: 18, j2: 30, j3: 22, j4: 34, j5: -42, gripper: 12 },
    isWelding: true,
    payloadKg: 18,
  },
  {
    t: 0.72,
    stageId: 'laser-weld',
    angles: { j1: 30, j2: 32, j3: 18, j4: 38, j5: 38, gripper: 12 },
    isWelding: true,
    payloadKg: 18,
  },
  {
    t: 0.86,
    stageId: 'retract-home',
    angles: { j1: 6, j2: 4, j3: 4, j4: 26, j5: 0, gripper: 78 },
    isWelding: false,
    payloadKg: 4,
  },
  {
    t: 1.0,
    stageId: 'pick-approach',
    angles: { j1: -46, j2: 18, j3: 24, j4: 38, j5: 0, gripper: 82 },
    isWelding: false,
    payloadKg: 4,
  },
];

function smoothstep(edge01: number): number {
  const x = clampNumber(edge01, 0, 1);
  return x * x * (3 - 2 * x);
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/**
 * Smooth parametric multi-waypoint Pick & Laser-Weld automation cycle (phase 0..1).
 */
export function sampleAutoCycle(rawPhase: number): AutoCycleSample {
  const phase = ((rawPhase % 1) + 1) % 1;

  let prev = AUTO_CYCLE_KEYFRAMES[0];
  let next = AUTO_CYCLE_KEYFRAMES[1];
  for (let i = 0; i < AUTO_CYCLE_KEYFRAMES.length - 1; i += 1) {
    const k0 = AUTO_CYCLE_KEYFRAMES[i];
    const k1 = AUTO_CYCLE_KEYFRAMES[i + 1];
    if (phase >= k0.t && phase <= k1.t) {
      prev = k0;
      next = k1;
      break;
    }
  }

  const span = Math.max(1e-5, next.t - prev.t);
  const u = smoothstep((phase - prev.t) / span);

  const angles = clampJointAngles({
    j1: lerp(prev.angles.j1, next.angles.j1, u),
    j2: lerp(prev.angles.j2, next.angles.j2, u),
    j3: lerp(prev.angles.j3, next.angles.j3, u),
    j4: lerp(prev.angles.j4, next.angles.j4, u),
    j5: lerp(prev.angles.j5, next.angles.j5, u),
    gripper: lerp(prev.angles.gripper, next.angles.gripper, u),
  });

  const isWelding = prev.stageId === 'laser-weld' && phase >= 0.49 && phase <= 0.74;

  return {
    angles,
    stageId: prev.stageId,
    isWelding,
    payloadKg: Math.round(lerp(prev.payloadKg, next.payloadKg, u)),
    cycleProgress01: phase,
  };
}
