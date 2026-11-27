import {
  clampJointAngles,
  clampNumber,
  computeForwardKinematics,
  HOME_JOINT_ANGLES,
  JOINT_LIMITS_DEG,
  ROBOT_GEOMETRY_MM,
  solveInverseKinematics,
} from './kinematics';
import type {
  GCodeCommand,
  GCodePlaybackSample,
  GCodeProgramValidationResult,
  GCodeWaypoint,
  JointAnglesDeg,
  MaintenanceRoiInput,
  MaintenanceRoiResult,
  OeeTelemetry,
  Point3Dmm,
  ValidatedWaypointSegment,
  VibrationFftResult,
  WaypointSafetyViolation,
  WeibullRulResult,
} from '../types/factory';

export const TABLE_SAFETY_GUARD_Z_MM = 120;
export const INNER_SINGULARITY_RADIUS_MM = 180;
export const MAX_ENVELOPE_REACH_MM =
  ROBOT_GEOMETRY_MM.upperArmL2 +
  ROBOT_GEOMETRY_MM.forearmL3 +
  ROBOT_GEOMETRY_MM.wristToolL4 +
  1;

export const RAPID_JOINT_SPEED_DEG_S = 95;
export const LINEAR_SERVO_CAP_DEG_S = 72;
export const AUX_MCODE_SWITCH_SEC = 0.4;
export const MIN_FEED_RATE_MM_S = 20;
export const MAX_FEED_RATE_MM_S = 800;

export const DEFAULT_MAINTENANCE_ROI_INPUT: MaintenanceRoiInput = {
  downtimeCostPerHrVnd: 48_000_000,
  plannedEventsPerYear: 6,
  avgUnplannedBreakdownHrs: 14,
  plannedSwapHrs: 1.5,
  spareBearingKitVnd: 15_550_000,
  reactiveBreakdownRepairVnd: 165_000_000,
  usdExchangeRateVnd: 25_400,
};

export const DEFAULT_GCODE_WAYPOINTS: GCodeWaypoint[] = [
  {
    id: 'wp-10',
    label: 'Rapid Approach Billet',
    command: 'G00',
    angles: { j1: -42, j2: 14, j3: 18, j4: 34, j5: 0, gripper: 82 },
    feedRateMmS: 450,
    dwellSec: 0,
    comment: 'Safe rapid above pick conveyor',
  },
  {
    id: 'wp-20',
    label: 'Transfer To Weld Jig',
    command: 'G00',
    angles: { j1: 12, j2: 26, j3: 20, j4: 34, j5: -36, gripper: 16 },
    feedRateMmS: 420,
    dwellSec: 0,
    comment: 'Position workpiece at laser seam origin',
  },
  {
    id: 'wp-30',
    label: 'Laser Beam Enable',
    command: 'M03',
    angles: { j1: 14, j2: 28, j3: 20, j4: 34, j5: -36, gripper: 14 },
    feedRateMmS: 180,
    dwellSec: 0.4,
    comment: 'Ignite fiber laser interlock',
  },
  {
    id: 'wp-40',
    label: 'Linear Seam Weld A',
    command: 'G01',
    angles: { j1: 24, j2: 31, j3: 18, j4: 36, j5: 10, gripper: 14 },
    feedRateMmS: 180,
    dwellSec: 0,
    comment: 'Controlled weld pass segment 1',
  },
  {
    id: 'wp-50',
    label: 'Linear Seam Weld B',
    command: 'G01',
    angles: { j1: 34, j2: 29, j3: 16, j4: 38, j5: 42, gripper: 14 },
    feedRateMmS: 160,
    dwellSec: 0,
    comment: 'Controlled weld pass segment 2',
  },
  {
    id: 'wp-60',
    label: 'Laser Beam Off',
    command: 'M05',
    angles: { j1: 34, j2: 24, j3: 14, j4: 34, j5: 18, gripper: 16 },
    feedRateMmS: 250,
    dwellSec: 0.4,
    comment: 'Shut down laser emitter',
  },
  {
    id: 'wp-70',
    label: 'Optical Seam Dwell QA',
    command: 'G04',
    angles: { j1: 28, j2: 20, j3: 12, j4: 30, j5: 0, gripper: 22 },
    feedRateMmS: 200,
    dwellSec: 1.4,
    comment: 'Hold for thermal & optical seam scan',
  },
  {
    id: 'wp-80',
    label: 'Rapid Retract Home',
    command: 'G00',
    angles: { j1: 0, j2: 4, j3: 4, j4: 24, j5: 0, gripper: 78 },
    feedRateMmS: 480,
    dwellSec: 0,
    comment: 'Return clear of tooling table',
  },
];

export const UNSAFE_COLLISION_WAYPOINT: GCodeWaypoint = {
  id: 'wp-collision-test',
  label: 'Unsafe Table Dip (Z < 120mm)',
  command: 'G01',
  angles: { j1: 20, j2: 52, j3: 48, j4: -18, j5: 0, gripper: 20 },
  feedRateMmS: 150,
  dwellSec: 0,
  comment: 'Triggers Z >= 120mm worktable safety guard',
};

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function distance3DMm(a: Point3Dmm, b: Point3Dmm): number {
  return Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
}

function maxJointDeltaDeg(a: JointAnglesDeg, b: JointAnglesDeg): number {
  return Math.max(
    Math.abs(b.j1 - a.j1),
    Math.abs(b.j2 - a.j2),
    Math.abs(b.j3 - a.j3),
    Math.abs(b.j4 - a.j4),
    Math.abs(b.j5 - a.j5),
  );
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function smoothstep(edge01: number): number {
  const x = clampNumber(edge01, 0, 1);
  return x * x * (3 - 2 * x);
}

/**
 * Validates a single waypoint against raw joint limits, workspace table safety guard (Z >= 120mm),
 * inner column singularity radius, outer spherical reach, and G01 feed bounds.
 */
export function validateWaypointLimits(
  waypoint: GCodeWaypoint,
  index: number,
): {
  tcpMm: Point3Dmm;
  clearanceZMm: number;
  horizontalReachMm: number;
  totalReachMm: number;
  violations: WaypointSafetyViolation[];
} {
  const violations: WaypointSafetyViolation[] = [];
  const jointChecks: Array<{
    axis: keyof typeof JOINT_LIMITS_DEG;
    label: string;
    value: number;
  }> = [
    { axis: 'j1', label: 'J1', value: waypoint.angles.j1 },
    { axis: 'j2', label: 'J2', value: waypoint.angles.j2 },
    { axis: 'j3', label: 'J3', value: waypoint.angles.j3 },
    { axis: 'j4', label: 'J4', value: waypoint.angles.j4 },
    { axis: 'j5', label: 'J5', value: waypoint.angles.j5 },
    { axis: 'gripper', label: 'Gripper', value: waypoint.angles.gripper },
  ];

  for (const jc of jointChecks) {
    const limits = JOINT_LIMITS_DEG[jc.axis];
    if (!Number.isFinite(jc.value) || jc.value < limits.min || jc.value > limits.max) {
      const bound = jc.value < limits.min ? limits.min : limits.max;
      violations.push({
        waypointIndex: index,
        waypointId: waypoint.id,
        code: 'JOINT_LIMIT',
        severity: 'error',
        messageEn: `N${(index + 1) * 10} ${jc.label}=${round1(jc.value)} exceeds [${limits.min}, ${limits.max}] limit.`,
        messageVi: `N${(index + 1) * 10} trục ${jc.label}=${round1(jc.value)} vượt giới hạn [${limits.min}, ${limits.max}].`,
        measuredValue: round1(jc.value),
        limitValue: bound,
      });
    }
  }

  const fk = computeForwardKinematics(waypoint.angles);
  // In CAD Y-up coordinates, vertical clearance above the tooling table is endEffectorMm.y (CNC Z-height).
  const clearanceZMm = fk.endEffectorMm.y;

  if (clearanceZMm < TABLE_SAFETY_GUARD_Z_MM) {
    violations.push({
      waypointIndex: index,
      waypointId: waypoint.id,
      code: 'FLOOR_COLLISION',
      severity: 'error',
      messageEn: `N${(index + 1) * 10} table collision guard tripped: Z=${clearanceZMm.toFixed(1)}mm < ${TABLE_SAFETY_GUARD_Z_MM}mm floor minimum.`,
      messageVi: `N${(index + 1) * 10} kích hoạt khóa chống va bàn máy: Z=${clearanceZMm.toFixed(1)}mm < ngưỡng an toàn ${TABLE_SAFETY_GUARD_Z_MM}mm.`,
      measuredValue: clearanceZMm,
      limitValue: TABLE_SAFETY_GUARD_Z_MM,
    });
  }

  if (fk.horizontalReachMm < INNER_SINGULARITY_RADIUS_MM) {
    violations.push({
      waypointIndex: index,
      waypointId: waypoint.id,
      code: 'INNER_SINGULARITY',
      severity: 'error',
      messageEn: `N${(index + 1) * 10} enters inner pedestal singularity zone (R=${fk.horizontalReachMm.toFixed(1)}mm < ${INNER_SINGULARITY_RADIUS_MM}mm).`,
      messageVi: `N${(index + 1) * 10} xâm nhập vùng kỳ dị trụ đế (R=${fk.horizontalReachMm.toFixed(1)}mm < ${INNER_SINGULARITY_RADIUS_MM}mm).`,
      measuredValue: fk.horizontalReachMm,
      limitValue: INNER_SINGULARITY_RADIUS_MM,
    });
  }

  if (fk.totalReachMm > MAX_ENVELOPE_REACH_MM) {
    violations.push({
      waypointIndex: index,
      waypointId: waypoint.id,
      code: 'REACH_EXCEEDED',
      severity: 'error',
      messageEn: `N${(index + 1) * 10} exceeds KR-60 spherical reach (${fk.totalReachMm.toFixed(1)}mm > ${MAX_ENVELOPE_REACH_MM}mm).`,
      messageVi: `N${(index + 1) * 10} vượt tầm với cầu KR-60 (${fk.totalReachMm.toFixed(1)}mm > ${MAX_ENVELOPE_REACH_MM}mm).`,
      measuredValue: fk.totalReachMm,
      limitValue: MAX_ENVELOPE_REACH_MM,
    });
  }

  if (
    waypoint.command === 'G01' &&
    (!Number.isFinite(waypoint.feedRateMmS) ||
      waypoint.feedRateMmS < MIN_FEED_RATE_MM_S ||
      waypoint.feedRateMmS > MAX_FEED_RATE_MM_S)
  ) {
    violations.push({
      waypointIndex: index,
      waypointId: waypoint.id,
      code: 'INVALID_FEED',
      severity: 'error',
      messageEn: `N${(index + 1) * 10} G01 feed ${waypoint.feedRateMmS} mm/s outside [${MIN_FEED_RATE_MM_S}, ${MAX_FEED_RATE_MM_S}] mm/s.`,
      messageVi: `N${(index + 1) * 10} tốc độ chạy dao G01 ${waypoint.feedRateMmS} mm/s ngoài vùng [${MIN_FEED_RATE_MM_S}, ${MAX_FEED_RATE_MM_S}] mm/s.`,
      measuredValue: waypoint.feedRateMmS,
      limitValue:
        waypoint.feedRateMmS < MIN_FEED_RATE_MM_S
          ? MIN_FEED_RATE_MM_S
          : MAX_FEED_RATE_MM_S,
    });
  }

  return {
    tcpMm: fk.endEffectorMm,
    clearanceZMm,
    horizontalReachMm: fk.horizontalReachMm,
    totalReachMm: fk.totalReachMm,
    violations,
  };
}

/**
 * Formats a sequence of validated segments into ISO 6983 industrial G-Code listing
 * (converting scene Y-up into standard CNC X/Y/Z-elevation coordinates).
 */
export function formatGCodeListing(segments: ValidatedWaypointSegment[]): string {
  const header = [
    '% O2026 (AEROFORGE KR-60 6-AXIS LASER CELL)',
    'G21 G90 G17 (METRIC MM / ABSOLUTE / XY PLANE)',
  ];

  const lines = segments.map((seg, idx) => {
    const lineNo = `N${(idx + 1) * 10}`;
    const wp = seg.waypoint;
    const x = seg.tcpMm.x.toFixed(1);
    const yCnc = seg.tcpMm.z.toFixed(1);
    const zHeight = seg.clearanceZMm.toFixed(1);
    const note = wp.label ? ` (${wp.label.toUpperCase()})` : '';

    if (wp.command === 'M03') {
      return `${lineNo} M03 S1800${note}`;
    }
    if (wp.command === 'M05') {
      return `${lineNo} M05${note}`;
    }
    if (wp.command === 'G04') {
      return `${lineNo} G04 P${Math.max(0.1, wp.dwellSec).toFixed(2)}${note}`;
    }
    if (wp.command === 'G01') {
      return `${lineNo} G01 X${x} Y${yCnc} Z${zHeight} F${Math.round(wp.feedRateMmS)}${note}`;
    }
    return `${lineNo} G00 X${x} Y${yCnc} Z${zHeight}${note}`;
  });

  return [...header, ...lines, 'M30 (END PROGRAM)', '%'].join('\n');
}

/**
 * Validates an entire multi-step 6-axis G-Code / waypoint trajectory program,
 * computing total cycle time, Euclidean TCP path length, laser-on time, and safety compliance.
 */
export function validateGCodeProgram(
  waypoints: GCodeWaypoint[],
): GCodeProgramValidationResult {
  if (waypoints.length === 0) {
    return {
      valid: false,
      safeToExecute: false,
      totalCycleTimeSec: 0,
      totalPathLengthMm: 0,
      laserOnDurationSec: 0,
      minClearanceZMm: 0,
      segments: [],
      violations: [],
      gcodeListing: '% O2026 (EMPTY PROGRAM)\nM30\n%',
    };
  }

  const allViolations: WaypointSafetyViolation[] = [];
  const segments: ValidatedWaypointSegment[] = [];

  let prevAngles: JointAnglesDeg = HOME_JOINT_ANGLES;
  let prevTcp: Point3Dmm = computeForwardKinematics(HOME_JOINT_ANGLES).endEffectorMm;
  let cumulativeSec = 0;
  let totalPathLengthMm = 0;
  let laserOnDurationSec = 0;
  let laserActive = false;
  let minClearanceZMm = Number.POSITIVE_INFINITY;

  for (let i = 0; i < waypoints.length; i += 1) {
    const wp = waypoints[i];
    const check = validateWaypointLimits(wp, i);
    allViolations.push(...check.violations);

    minClearanceZMm = Math.min(minClearanceZMm, check.clearanceZMm);

    // Update laser beam state machine
    if (wp.command === 'M03') {
      laserActive = true;
    } else if (wp.command === 'M05' || wp.command === 'G00') {
      // Industrial safety interlock: G00 rapid traverse forces laser beam off
      laserActive = false;
    }

    const segmentDistanceMm =
      i === 0 ? 0 : round1(distance3DMm(prevTcp, check.tcpMm));
    const maxDeltaDeg =
      i === 0 ? 0 : maxJointDeltaDeg(prevAngles, clampJointAngles(wp.angles));

    let durationSec = 0;
    if (wp.command === 'G04') {
      const moveSec = maxDeltaDeg > 0.1 ? maxDeltaDeg / RAPID_JOINT_SPEED_DEG_S : 0;
      durationSec = Math.max(0.25, moveSec + Math.max(0.2, wp.dwellSec));
    } else if (wp.command === 'M03' || wp.command === 'M05') {
      const moveSec = maxDeltaDeg > 0.1 ? maxDeltaDeg / RAPID_JOINT_SPEED_DEG_S : 0;
      durationSec = Math.max(AUX_MCODE_SWITCH_SEC, moveSec + AUX_MCODE_SWITCH_SEC);
    } else if (wp.command === 'G01') {
      const safeFeed = clampNumber(
        wp.feedRateMmS,
        MIN_FEED_RATE_MM_S,
        MAX_FEED_RATE_MM_S,
      );
      const tcpTime = segmentDistanceMm / safeFeed;
      const servoTime = maxDeltaDeg / LINEAR_SERVO_CAP_DEG_S;
      durationSec = Math.max(0.45, tcpTime, servoTime);
    } else {
      // G00 Rapid move
      const rapidTime = maxDeltaDeg / RAPID_JOINT_SPEED_DEG_S;
      durationSec = i === 0 ? 0.5 : Math.max(0.45, rapidTime);
    }

    durationSec = round2(durationSec);
    const startSec = round2(cumulativeSec);
    cumulativeSec = round2(cumulativeSec + durationSec);

    totalPathLengthMm += segmentDistanceMm;
    if (laserActive && wp.command === 'G01') {
      laserOnDurationSec += durationSec;
    }

    segments.push({
      index: i,
      waypoint: wp,
      tcpMm: check.tcpMm,
      clearanceZMm: check.clearanceZMm,
      horizontalReachMm: check.horizontalReachMm,
      totalReachMm: check.totalReachMm,
      segmentDistanceMm,
      segmentDurationSec: durationSec,
      cumulativeStartSec: startSec,
      cumulativeEndSec: cumulativeSec,
      laserActive: laserActive && (wp.command === 'G01' || wp.command === 'M03'),
      isSafe: check.violations.length === 0,
    });

    prevAngles = clampJointAngles(wp.angles);
    prevTcp = check.tcpMm;
  }

  const hasError = allViolations.some((v) => v.severity === 'error');

  return {
    valid: !hasError,
    safeToExecute: !hasError,
    totalCycleTimeSec: round2(cumulativeSec),
    totalPathLengthMm: round1(totalPathLengthMm),
    laserOnDurationSec: round2(laserOnDurationSec),
    minClearanceZMm:
      Number.isFinite(minClearanceZMm) ? round1(minClearanceZMm) : 0,
    segments,
    violations: allViolations,
    gcodeListing: formatGCodeListing(segments),
  };
}

/**
 * Samples the 6-axis robotic arm pose smoothly at any elapsed playback timestamp (seconds).
 * Supports looping across the entire validated G-Code trajectory.
 */
export function sampleGCodeProgram(
  waypoints: GCodeWaypoint[],
  elapsedSec: number,
  precomputed?: GCodeProgramValidationResult,
): GCodePlaybackSample {
  const validation = precomputed ?? validateGCodeProgram(waypoints);

  if (validation.segments.length === 0 || validation.totalCycleTimeSec <= 0) {
    const fk = computeForwardKinematics(HOME_JOINT_ANGLES);
    return {
      angles: HOME_JOINT_ANGLES,
      isWelding: false,
      activeWaypointIndex: 0,
      activeCommand: 'G00',
      activeLabel: 'IDLE',
      elapsedSec: 0,
      totalCycleTimeSec: 0,
      progress01: 0,
      tcpMm: fk.endEffectorMm,
    };
  }

  const total = validation.totalCycleTimeSec;
  const wrapped = ((elapsedSec % total) + total) % total;

  let activeIdx = 0;
  for (let i = 0; i < validation.segments.length; i += 1) {
    const seg = validation.segments[i];
    if (wrapped >= seg.cumulativeStartSec && wrapped <= seg.cumulativeEndSec) {
      activeIdx = i;
      break;
    }
  }

  const seg = validation.segments[activeIdx];
  const prevSeg =
    activeIdx > 0
      ? validation.segments[activeIdx - 1]
      : validation.segments[validation.segments.length - 1];

  const span = Math.max(1e-4, seg.cumulativeEndSec - seg.cumulativeStartSec);
  const rawU = clampNumber((wrapped - seg.cumulativeStartSec) / span, 0, 1);

  let angles: JointAnglesDeg;
  if (seg.waypoint.command === 'G04' || seg.waypoint.command === 'M03' || seg.waypoint.command === 'M05') {
    // Settle in first 25%, hold steady during dwell / M-code interlock
    const u = smoothstep(Math.min(1, rawU / 0.25));
    const fromAngles = clampJointAngles(prevSeg.waypoint.angles);
    const toAngles = clampJointAngles(seg.waypoint.angles);
    angles = clampJointAngles({
      j1: lerp(fromAngles.j1, toAngles.j1, u),
      j2: lerp(fromAngles.j2, toAngles.j2, u),
      j3: lerp(fromAngles.j3, toAngles.j3, u),
      j4: lerp(fromAngles.j4, toAngles.j4, u),
      j5: lerp(fromAngles.j5, toAngles.j5, u),
      gripper: lerp(fromAngles.gripper, toAngles.gripper, u),
    });
  } else {
    // G01 linear weld uses constant velocity interpolation; G00 rapid uses smoothstep S-curve
    const u = seg.waypoint.command === 'G01' ? rawU : smoothstep(rawU);
    const fromAngles = clampJointAngles(prevSeg.waypoint.angles);
    const toAngles = clampJointAngles(seg.waypoint.angles);
    angles = clampJointAngles({
      j1: lerp(fromAngles.j1, toAngles.j1, u),
      j2: lerp(fromAngles.j2, toAngles.j2, u),
      j3: lerp(fromAngles.j3, toAngles.j3, u),
      j4: lerp(fromAngles.j4, toAngles.j4, u),
      j5: lerp(fromAngles.j5, toAngles.j5, u),
      gripper: lerp(fromAngles.gripper, toAngles.gripper, u),
    });
  }

  const fk = computeForwardKinematics(angles);

  return {
    angles,
    isWelding: seg.laserActive,
    activeWaypointIndex: activeIdx,
    activeCommand: seg.waypoint.command,
    activeLabel: seg.waypoint.label,
    elapsedSec: round2(wrapped),
    totalCycleTimeSec: total,
    progress01: round2(wrapped / total),
    tcpMm: fk.endEffectorMm,
  };
}

/**
 * Immutable helper to reorder waypoints cleanly (Move Up / Move Down).
 */
export function reorderWaypoints(
  waypoints: GCodeWaypoint[],
  fromIndex: number,
  toIndex: number,
): GCodeWaypoint[] {
  if (
    fromIndex < 0 ||
    fromIndex >= waypoints.length ||
    toIndex < 0 ||
    toIndex >= waypoints.length ||
    fromIndex === toIndex
  ) {
    return [...waypoints];
  }
  const next = [...waypoints];
  const [moved] = next.splice(fromIndex, 1);
  next.splice(toIndex, 0, moved);
  return next;
}

/**
 * Parses an ISO 6983 industrial G-Code script (`G00`, `G01`, `G04`, `M03`, `M05`)
 * with Cartesian `X/Y/Z` (converted to Three.js Y-up via IK) or direct `J1..J5` tokens.
 */
export function parseGCodeScript(script: string): GCodeWaypoint[] {
  const lines = script
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('%') && !line.startsWith(';'));

  const waypoints: GCodeWaypoint[] = [];
  let lastAngles: JointAnglesDeg = { ...HOME_JOINT_ANGLES };
  let lastFeed = 180;

  for (let i = 0; i < lines.length; i += 1) {
    const raw = lines[i];
    const commentMatch = raw.match(/\(([^)]*)\)/);
    const comment = commentMatch ? commentMatch[1].trim() : undefined;
    const cleaned = raw.replace(/\([^)]*\)/g, '').trim().toUpperCase();
    if (!cleaned) continue;

    const cmdMatch = cleaned.match(/\b(G00|G01|G04|M03|M05)\b/);
    if (!cmdMatch) continue;
    const command = cmdMatch[1] as GCodeCommand;

    const readNum = (token: string): number | null => {
      const m = cleaned.match(new RegExp(`\\b${token}(-?\\d+(?:\\.\\d+)?)`));
      return m ? Number(m[1]) : null;
    };

    const feed = readNum('F');
    if (feed !== null) lastFeed = feed;
    const dwellP = readNum('P');

    const x = readNum('X');
    const yCnc = readNum('Y');
    const zHeight = readNum('Z');
    const j1 = readNum('J1');
    const j2 = readNum('J2');
    const j3 = readNum('J3');
    const j4 = readNum('J4');
    const j5 = readNum('J5');

    let nextAngles: JointAnglesDeg = { ...lastAngles };
    if (j1 !== null || j2 !== null || j3 !== null || j4 !== null || j5 !== null) {
      nextAngles = {
        j1: j1 ?? lastAngles.j1,
        j2: j2 ?? lastAngles.j2,
        j3: j3 ?? lastAngles.j3,
        j4: j4 ?? lastAngles.j4,
        j5: j5 ?? lastAngles.j5,
        gripper: lastAngles.gripper,
      };
    } else if (x !== null || yCnc !== null || zHeight !== null) {
      const prevFk = computeForwardKinematics(lastAngles).endEffectorMm;
      const targetThreeMm: Point3Dmm = {
        x: x ?? prevFk.x,
        y: zHeight ?? prevFk.y, // CNC Z-elevation -> Three.js +Y up
        z: yCnc ?? prevFk.z, // CNC Y-lateral -> Three.js +Z aisle
      };
      const solved = solveInverseKinematics(targetThreeMm, 160, lastAngles.j5, lastAngles.gripper);
      nextAngles = solved.angles;
    }

    waypoints.push({
      id: `wp-parsed-${waypoints.length + 1}`,
      label: comment || `${command} Step ${waypoints.length + 1}`,
      command,
      angles: nextAngles,
      feedRateMmS: lastFeed,
      dwellSec: command === 'G04' ? (dwellP ?? 1.2) : command === 'M03' || command === 'M05' ? 0.4 : 0,
      comment,
    });

    lastAngles = clampJointAngles(nextAngles);
  }

  return waypoints;
}

/**
 * Predictive Maintenance Downtime ROI Simulator directly coupled to live ISO 10816 Vibration FFT
 * and Weibull RUL survival analytics.
 */
export function computePredictiveMaintenanceRoi(
  input: MaintenanceRoiInput,
  fft: VibrationFftResult,
  rul: WeibullRulResult,
  telemetry: OeeTelemetry,
): MaintenanceRoiResult {
  const downtimeCostPerHrVnd = Math.max(5_000_000, input.downtimeCostPerHrVnd);
  const plannedEventsPerYear = clampNumber(Math.round(input.plannedEventsPerYear), 1, 24);
  const avgUnplannedBreakdownHrs = clampNumber(input.avgUnplannedBreakdownHrs, 2, 72);
  const plannedSwapHrs = clampNumber(input.plannedSwapHrs, 0.5, 12);
  const spareBearingKitVnd = Math.max(1_000_000, input.spareBearingKitVnd);
  const reactiveBreakdownRepairVnd = Math.max(
    spareBearingKitVnd,
    input.reactiveBreakdownRepairVnd,
  );
  const usdRate = Math.max(20_000, input.usdExchangeRateVnd);

  // Live ISO 10816 + Weibull RUL risk escalation factor
  const zoneBoost =
    fft.isoZone === 'D' ? 0.42 : fft.isoZone === 'C' ? 0.24 : fft.isoZone === 'B' ? 0.1 : 0;
  const rulBoost = clampNumber(rul.failureProbability30dPct / 220, 0, 0.45);
  const thermalBoost = telemetry.spindleTempC > 85 ? 0.12 : 0;
  const liveRiskMultiplier = round2(1 + zoneBoost + rulBoost + thermalBoost);

  const liveUrgencyLevel: MaintenanceRoiResult['liveUrgencyLevel'] =
    fft.isoZone === 'D' || rul.rulHours < 500 || telemetry.statusLevel === 'critical'
      ? 'critical'
      : fft.isoZone === 'C' || rul.failureProbability30dPct > 25 || telemetry.statusLevel === 'warning'
        ? 'elevated'
        : 'routine';

  const projectedFailureWindowDays = Math.max(1, Math.round(rul.rulHours / 24));

  // Avoided downtime hours per year: planned shift-end cartridge swaps vs catastrophic unplanned seizure
  const avoidedHoursPerEvent = Math.max(0.5, avgUnplannedBreakdownHrs - plannedSwapHrs);
  const avoidedDowntimeHoursPerYear = round1(
    plannedEventsPerYear * avoidedHoursPerEvent * liveRiskMultiplier,
  );

  // Planned predictive annual OPEX (scheduled off-shift swap labor + SKF bearing BOM)
  // Planned swaps happen during scheduled shift changeover -> only 15% production loss penalty
  const plannedDowntimePenaltyPerEvent = plannedSwapHrs * downtimeCostPerHrVnd * 0.15;
  const plannedAnnualCostVnd = Math.round(
    plannedEventsPerYear * (spareBearingKitVnd + plannedDowntimePenaltyPerEvent),
  );

  // Reactive breakdown annual OPEX (unplanned emergency stoppage + spindle shaft rebuild + scrap)
  const reactiveAnnualCostVnd = Math.round(
    plannedEventsPerYear *
      liveRiskMultiplier *
      (avgUnplannedBreakdownHrs * downtimeCostPerHrVnd + reactiveBreakdownRepairVnd),
  );

  const annualOpexSavingsVnd = Math.max(0, reactiveAnnualCostVnd - plannedAnnualCostVnd);
  const annualOpexSavingsUsd = Math.round(annualOpexSavingsVnd / usdRate);

  const avoidedDowntimeValueVnd = Math.round(
    avoidedDowntimeHoursPerYear * downtimeCostPerHrVnd,
  );
  const partsCostDeltaVnd = Math.round(
    plannedEventsPerYear * (reactiveBreakdownRepairVnd - spareBearingKitVnd),
  );

  // Enterprise predictive monitoring + sensor retrofit capex proxy (180M VND / bay)
  const retrofitCapexVnd = 180_000_000;
  const roiPct =
    plannedAnnualCostVnd > 0
      ? Math.round((annualOpexSavingsVnd / (plannedAnnualCostVnd + retrofitCapexVnd)) * 100)
      : 0;
  const paybackMonths =
    annualOpexSavingsVnd > 0
      ? round1((retrofitCapexVnd / annualOpexSavingsVnd) * 12)
      : 0;

  return {
    liveRiskMultiplier,
    liveUrgencyLevel,
    projectedFailureWindowDays,
    avoidedDowntimeHoursPerYear,
    plannedAnnualCostVnd,
    reactiveAnnualCostVnd,
    annualOpexSavingsVnd,
    annualOpexSavingsUsd,
    avoidedDowntimeValueVnd,
    partsCostDeltaVnd,
    roiPct,
    paybackMonths,
  };
}
