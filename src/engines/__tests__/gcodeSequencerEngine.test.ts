import { describe, expect, it } from 'vitest';
import { INITIAL_ACTIVE_FAULTS } from '../../data/factoryCatalog';
import {
  computeOeeTelemetry,
  computeVibrationFft,
  computeWeibullRul,
} from '../factoryTwin';
import {
  computePredictiveMaintenanceRoi,
  DEFAULT_GCODE_WAYPOINTS,
  DEFAULT_MAINTENANCE_ROI_INPUT,
  formatGCodeListing,
  parseGCodeScript,
  reorderWaypoints,
  sampleGCodeProgram,
  TABLE_SAFETY_GUARD_Z_MM,
  UNSAFE_COLLISION_WAYPOINT,
  validateGCodeProgram,
  validateWaypointLimits,
} from '../gcodeSequencerEngine';
import type { GCodeWaypoint } from '../../types/factory';

describe('6-Axis CNC G-Code Sequencer Engine & Safety Guard', () => {
  it('validates the default 8-step aerospace weld sequence as safe with Z >= 120mm', () => {
    const result = validateGCodeProgram(DEFAULT_GCODE_WAYPOINTS);
    expect(result.valid).toBe(true);
    expect(result.safeToExecute).toBe(true);
    expect(result.violations).toHaveLength(0);
    expect(result.segments).toHaveLength(DEFAULT_GCODE_WAYPOINTS.length);
    expect(result.minClearanceZMm).toBeGreaterThanOrEqual(TABLE_SAFETY_GUARD_Z_MM);
    expect(result.totalCycleTimeSec).toBeGreaterThan(4);
    expect(result.totalPathLengthMm).toBeGreaterThan(200);
  });

  it('includes all five industrial CNC commands (G00, G01, G04, M03, M05) in default program', () => {
    const commands = new Set(DEFAULT_GCODE_WAYPOINTS.map((w) => w.command));
    expect(commands.has('G00')).toBe(true);
    expect(commands.has('G01')).toBe(true);
    expect(commands.has('G04')).toBe(true);
    expect(commands.has('M03')).toBe(true);
    expect(commands.has('M05')).toBe(true);
  });

  it('tracks laser beam state strictly between M03 and M05 and turns off on G00 rapid', () => {
    const result = validateGCodeProgram(DEFAULT_GCODE_WAYPOINTS);
    expect(result.segments[0].laserActive).toBe(false); // G00
    expect(result.segments[1].laserActive).toBe(false); // G00
    expect(result.segments[2].laserActive).toBe(true); // M03
    expect(result.segments[3].laserActive).toBe(true); // G01 while laser ON
    expect(result.segments[4].laserActive).toBe(true); // G01 while laser ON
    expect(result.segments[5].laserActive).toBe(false); // M05
    expect(result.segments[6].laserActive).toBe(false); // G04 dwell
    expect(result.segments[7].laserActive).toBe(false); // G00 retract
    expect(result.laserOnDurationSec).toBeGreaterThan(0);
  });

  it('rejects any waypoint violating the Z >= 120mm worktable safety collision guard', () => {
    const check = validateWaypointLimits(UNSAFE_COLLISION_WAYPOINT, 0);
    expect(check.clearanceZMm).toBeLessThan(TABLE_SAFETY_GUARD_Z_MM);
    expect(check.violations.some((v) => v.code === 'FLOOR_COLLISION')).toBe(true);

    const programResult = validateGCodeProgram([
      ...DEFAULT_GCODE_WAYPOINTS.slice(0, 3),
      UNSAFE_COLLISION_WAYPOINT,
    ]);
    expect(programResult.valid).toBe(false);
    expect(programResult.safeToExecute).toBe(false);
    expect(programResult.minClearanceZMm).toBeLessThan(TABLE_SAFETY_GUARD_Z_MM);
  });

  it('detects out-of-range joint angles across J1..J5 without silently passing', () => {
    const badJointWp: GCodeWaypoint = {
      id: 'wp-bad-joint',
      label: 'Over-rotated J1 & J2',
      command: 'G00',
      angles: { j1: 195, j2: -80, j3: 10, j4: 0, j5: 0, gripper: 50 },
      feedRateMmS: 300,
      dwellSec: 0,
    };
    const check = validateWaypointLimits(badJointWp, 2);
    const jointViolations = check.violations.filter((v) => v.code === 'JOINT_LIMIT');
    expect(jointViolations.length).toBeGreaterThanOrEqual(2);
  });

  it('detects inner pedestal singularity radius violation (horizontalReach < 180mm)', () => {
    const innerWp: GCodeWaypoint = {
      id: 'wp-inner',
      label: 'Column Self-Collision',
      command: 'G00',
      angles: { j1: 0, j2: -30, j3: -30, j4: -30, j5: 0, gripper: 50 },
      feedRateMmS: 300,
      dwellSec: 0,
    };
    const check = validateWaypointLimits(innerWp, 1);
    expect(check.horizontalReachMm).toBeLessThan(180);
    expect(check.violations.some((v) => v.code === 'INNER_SINGULARITY')).toBe(true);
  });

  it('rejects G01 feed rates outside [20, 800] mm/s', () => {
    const badFeedWp: GCodeWaypoint = {
      ...DEFAULT_GCODE_WAYPOINTS[3],
      id: 'wp-bad-feed',
      feedRateMmS: 1200,
    };
    const check = validateWaypointLimits(badFeedWp, 0);
    expect(check.violations.some((v) => v.code === 'INVALID_FEED')).toBe(true);
  });

  it('increases G01 cycle time when feed rate is slowed down', () => {
    const fastProgram = DEFAULT_GCODE_WAYPOINTS.map((w) =>
      w.command === 'G01' ? { ...w, feedRateMmS: 350 } : w,
    );
    const slowProgram = DEFAULT_GCODE_WAYPOINTS.map((w) =>
      w.command === 'G01' ? { ...w, feedRateMmS: 40 } : w,
    );
    const fastRes = validateGCodeProgram(fastProgram);
    const slowRes = validateGCodeProgram(slowProgram);
    expect(slowRes.totalCycleTimeSec).toBeGreaterThan(fastRes.totalCycleTimeSec);
  });

  it('adds dwell duration accurately for G04 inspection waypoints', () => {
    const shortDwell = DEFAULT_GCODE_WAYPOINTS.map((w) =>
      w.command === 'G04' ? { ...w, dwellSec: 0.5 } : w,
    );
    const longDwell = DEFAULT_GCODE_WAYPOINTS.map((w) =>
      w.command === 'G04' ? { ...w, dwellSec: 3.5 } : w,
    );
    const delta =
      validateGCodeProgram(longDwell).totalCycleTimeSec -
      validateGCodeProgram(shortDwell).totalCycleTimeSec;
    expect(delta).toBeCloseTo(3.0, 1);
  });

  it('handles empty waypoint array gracefully as unsafe/invalid', () => {
    const res = validateGCodeProgram([]);
    expect(res.valid).toBe(false);
    expect(res.safeToExecute).toBe(false);
    expect(res.totalCycleTimeSec).toBe(0);
    expect(res.segments).toHaveLength(0);
  });

  it('interpolates smooth 6-axis playback poses across the full cycle with laser arc state', () => {
    const validation = validateGCodeProgram(DEFAULT_GCODE_WAYPOINTS);
    const startSample = sampleGCodeProgram(DEFAULT_GCODE_WAYPOINTS, 0.05, validation);
    expect(startSample.activeWaypointIndex).toBe(0);
    expect(startSample.isWelding).toBe(false);
    expect(startSample.progress01).toBeGreaterThanOrEqual(0);

    // Midpoint of first G01 weld segment (index 3)
    const weldSeg = validation.segments[3];
    const weldMidTime = (weldSeg.cumulativeStartSec + weldSeg.cumulativeEndSec) / 2;
    const weldSample = sampleGCodeProgram(DEFAULT_GCODE_WAYPOINTS, weldMidTime, validation);
    expect(weldSample.activeWaypointIndex).toBe(3);
    expect(weldSample.activeCommand).toBe('G01');
    expect(weldSample.isWelding).toBe(true);

    // Dwell QA step (index 6) has laser off
    const dwellSeg = validation.segments[6];
    const dwellMidTime = (dwellSeg.cumulativeStartSec + dwellSeg.cumulativeEndSec) / 2;
    const dwellSample = sampleGCodeProgram(DEFAULT_GCODE_WAYPOINTS, dwellMidTime, validation);
    expect(dwellSample.activeCommand).toBe('G04');
    expect(dwellSample.isWelding).toBe(false);
  });

  it('wraps playback cleanly when elapsedSec exceeds totalCycleTimeSec', () => {
    const validation = validateGCodeProgram(DEFAULT_GCODE_WAYPOINTS);
    const s1 = sampleGCodeProgram(DEFAULT_GCODE_WAYPOINTS, 1.25, validation);
    const s2 = sampleGCodeProgram(
      DEFAULT_GCODE_WAYPOINTS,
      1.25 + validation.totalCycleTimeSec,
      validation,
    );
    expect(s2.activeWaypointIndex).toBe(s1.activeWaypointIndex);
    expect(s2.angles.j1).toBeCloseTo(s1.angles.j1, 1);
  });

  it('reorders waypoints immutably without mutating the original array', () => {
    const originalIds = DEFAULT_GCODE_WAYPOINTS.map((w) => w.id);
    const reordered = reorderWaypoints(DEFAULT_GCODE_WAYPOINTS, 1, 2);
    expect(DEFAULT_GCODE_WAYPOINTS.map((w) => w.id)).toEqual(originalIds);
    expect(reordered[1].id).toBe(originalIds[2]);
    expect(reordered[2].id).toBe(originalIds[1]);
  });

  it('returns an unchanged copy when reorder indices are out of bounds', () => {
    const res = reorderWaypoints(DEFAULT_GCODE_WAYPOINTS, -1, 2);
    expect(res.map((w) => w.id)).toEqual(DEFAULT_GCODE_WAYPOINTS.map((w) => w.id));
  });

  it('formats valid ISO 6983 G-Code listing containing header, N-blocks, and M30 footer', () => {
    const validation = validateGCodeProgram(DEFAULT_GCODE_WAYPOINTS);
    const listing = formatGCodeListing(validation.segments);
    expect(listing).toContain('% O2026');
    expect(listing).toContain('N10 G00');
    expect(listing).toContain('M03 S1800');
    expect(listing).toContain('G01 X');
    expect(listing).toContain('M05');
    expect(listing).toContain('G04 P');
    expect(listing).toContain('M30');
  });

  it('parses Cartesian & joint-space ISO 6983 G-Code script into executable waypoints', () => {
    const script = [
      '% O9001',
      'N10 G00 X900 Y0 Z950 (APPROACH)',
      'N20 M03 (LASER ON)',
      'N30 G01 X980 Y-200 Z840 F180 (WELD PASS)',
      'N40 M05 (LASER OFF)',
      'N50 G04 P1.5 (DWELL INSPECT)',
      'M30',
    ].join('\n');

    const parsed = parseGCodeScript(script);
    expect(parsed).toHaveLength(5);
    expect(parsed.map((w) => w.command)).toEqual(['G00', 'M03', 'G01', 'M05', 'G04']);
    expect(parsed[2].feedRateMmS).toBe(180);
    expect(parsed[4].dwellSec).toBe(1.5);

    const validated = validateGCodeProgram(parsed);
    expect(validated.safeToExecute).toBe(true);
    expect(validated.minClearanceZMm).toBeGreaterThanOrEqual(TABLE_SAFETY_GUARD_Z_MM);
  });

  it('enforces G00 rapid laser-off interlock even if M03 was left enabled', () => {
    const program: GCodeWaypoint[] = [
      { ...DEFAULT_GCODE_WAYPOINTS[2], command: 'M03' },
      { ...DEFAULT_GCODE_WAYPOINTS[0], command: 'G00' },
    ];
    const res = validateGCodeProgram(program);
    expect(res.segments[0].laserActive).toBe(true);
    expect(res.segments[1].laserActive).toBe(false);
  });
});

describe('Predictive Maintenance Downtime ROI Simulator (ISO 10816 + Weibull Linked)', () => {
  it('computes positive annual OPEX savings in VND and USD for nominal ISO Zone A plant', () => {
    const faults = { ...INITIAL_ACTIVE_FAULTS };
    const telemetry = computeOeeTelemetry(faults, 412, 4);
    const fft = computeVibrationFft(faults, 0);
    const rul = computeWeibullRul(faults, fft.rmsVelocityMmS, telemetry.spindleTempC);

    const roi = computePredictiveMaintenanceRoi(
      DEFAULT_MAINTENANCE_ROI_INPUT,
      fft,
      rul,
      telemetry,
    );

    expect(roi.liveUrgencyLevel).toBe('routine');
    expect(roi.avoidedDowntimeHoursPerYear).toBeGreaterThan(60);
    expect(roi.reactiveAnnualCostVnd).toBeGreaterThan(roi.plannedAnnualCostVnd);
    expect(roi.annualOpexSavingsVnd).toBeGreaterThan(2_000_000_000);
    expect(roi.annualOpexSavingsUsd).toBeGreaterThan(80_000);
    expect(roi.roiPct).toBeGreaterThan(100);
    expect(roi.paybackMonths).toBeGreaterThan(0);
    expect(roi.paybackMonths).toBeLessThan(6);
  });

  it('escalates liveRiskMultiplier and urgency to critical when Bearing Crack (ISO Zone D) is injected', () => {
    const nominalFaults = { ...INITIAL_ACTIVE_FAULTS };
    const crackFaults = { ...INITIAL_ACTIVE_FAULTS, 'bearing-crack': true };

    const nomTel = computeOeeTelemetry(nominalFaults, 412, 4);
    const nomFft = computeVibrationFft(nominalFaults, 0);
    const nomRul = computeWeibullRul(nominalFaults, nomFft.rmsVelocityMmS, nomTel.spindleTempC);
    const nomRoi = computePredictiveMaintenanceRoi(
      DEFAULT_MAINTENANCE_ROI_INPUT,
      nomFft,
      nomRul,
      nomTel,
    );

    const crkTel = computeOeeTelemetry(crackFaults, 412, 4);
    const crkFft = computeVibrationFft(crackFaults, 0);
    const crkRul = computeWeibullRul(crackFaults, crkFft.rmsVelocityMmS, crkTel.spindleTempC);
    const crkRoi = computePredictiveMaintenanceRoi(
      DEFAULT_MAINTENANCE_ROI_INPUT,
      crkFft,
      crkRul,
      crkTel,
    );

    expect(crkFft.isoZone).toBe('D');
    expect(crkRoi.liveUrgencyLevel).toBe('critical');
    expect(crkRoi.liveRiskMultiplier).toBeGreaterThan(nomRoi.liveRiskMultiplier);
    expect(crkRoi.avoidedDowntimeHoursPerYear).toBeGreaterThan(nomRoi.avoidedDowntimeHoursPerYear);
    expect(crkRoi.annualOpexSavingsVnd).toBeGreaterThan(nomRoi.annualOpexSavingsVnd);
    expect(crkRoi.projectedFailureWindowDays).toBeLessThan(nomRoi.projectedFailureWindowDays);
  });

  it('scales avoided downtime and OPEX savings monotonically with hourly downtime cost', () => {
    const faults = { ...INITIAL_ACTIVE_FAULTS };
    const telemetry = computeOeeTelemetry(faults, 412, 4);
    const fft = computeVibrationFft(faults, 0);
    const rul = computeWeibullRul(faults, fft.rmsVelocityMmS, telemetry.spindleTempC);

    const low = computePredictiveMaintenanceRoi(
      { ...DEFAULT_MAINTENANCE_ROI_INPUT, downtimeCostPerHrVnd: 20_000_000 },
      fft,
      rul,
      telemetry,
    );
    const high = computePredictiveMaintenanceRoi(
      { ...DEFAULT_MAINTENANCE_ROI_INPUT, downtimeCostPerHrVnd: 80_000_000 },
      fft,
      rul,
      telemetry,
    );

    expect(high.annualOpexSavingsVnd).toBeGreaterThan(low.annualOpexSavingsVnd);
    expect(high.annualOpexSavingsUsd).toBeGreaterThan(low.annualOpexSavingsUsd);
  });

  it('computes accurate USD conversion using configured VND/USD exchange rate', () => {
    const faults = { ...INITIAL_ACTIVE_FAULTS };
    const telemetry = computeOeeTelemetry(faults, 412, 4);
    const fft = computeVibrationFft(faults, 0);
    const rul = computeWeibullRul(faults, fft.rmsVelocityMmS, telemetry.spindleTempC);

    const roi = computePredictiveMaintenanceRoi(
      { ...DEFAULT_MAINTENANCE_ROI_INPUT, usdExchangeRateVnd: 25_000 },
      fft,
      rul,
      telemetry,
    );
    expect(roi.annualOpexSavingsUsd).toBe(Math.round(roi.annualOpexSavingsVnd / 25_000));
  });

  it('calculates spare bearing vs reactive breakdown cost delta accurately', () => {
    const faults = { ...INITIAL_ACTIVE_FAULTS };
    const telemetry = computeOeeTelemetry(faults, 412, 4);
    const fft = computeVibrationFft(faults, 0);
    const rul = computeWeibullRul(faults, fft.rmsVelocityMmS, telemetry.spindleTempC);

    const roi = computePredictiveMaintenanceRoi(
      {
        ...DEFAULT_MAINTENANCE_ROI_INPUT,
        plannedEventsPerYear: 4,
        spareBearingKitVnd: 15_000_000,
        reactiveBreakdownRepairVnd: 165_000_000,
      },
      fft,
      rul,
      telemetry,
    );
    expect(roi.partsCostDeltaVnd).toBe(4 * (165_000_000 - 15_000_000));
  });
});
