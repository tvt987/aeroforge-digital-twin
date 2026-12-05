import { describe, expect, it } from 'vitest';
import golden from '../../../tests/golden_vectors.json';
import {
  computeForwardKinematics,
  ROBOT_GEOMETRY_MM,
  solveInverseKinematics,
} from '../kinematics';
import {
  INNER_SINGULARITY_RADIUS_MM,
  MAX_ENVELOPE_REACH_MM,
  TABLE_SAFETY_GUARD_Z_MM,
  validateGCodeProgram,
} from '../gcodeSequencerEngine';
import { classifyIso10816Zone, computeOeeTelemetry } from '../factoryTwin';
import { analyzeSpcBatches } from '../spcQualityEngine';
import {
  analyzeWeibullMaintenance,
  optimizeIso50001Bess,
  weibullConditionalMedianRul,
  weibullReliability,
} from '../reliabilityEnergyEngine';
import type { ActiveFaults, GCodeWaypoint, WeibullAssetId } from '../../types/factory';

describe('Wave 11 Shared tests/golden_vectors.json Cross-Language Parity (FE Vitest)', () => {
  it('locks canonical KR-60 geometry and hard safety envelope constants', () => {
    const g = golden.kinematicsGeometryMm;
    expect(ROBOT_GEOMETRY_MM.baseHeightD1).toBe(g.d1);
    expect(ROBOT_GEOMETRY_MM.shoulderOffsetA1).toBe(g.a1);
    expect(ROBOT_GEOMETRY_MM.upperArmL2).toBe(g.l2);
    expect(ROBOT_GEOMETRY_MM.forearmL3).toBe(g.l3);
    expect(ROBOT_GEOMETRY_MM.wristToolL4).toBe(g.l4);
    expect(TABLE_SAFETY_GUARD_Z_MM).toBe(g.clearanceZMinMm);
    expect(INNER_SINGULARITY_RADIUS_MM).toBe(g.horizontalReachMinMm);
    expect(MAX_ENVELOPE_REACH_MM).toBe(g.totalReachMaxMm);
  });

  for (const vec of golden.forwardKinematicsVectors) {
    it(`FK golden parity [${vec.id}]`, () => {
      const fk = computeForwardKinematics(vec.angles, vec.payloadKg);
      expect(fk.shoulderMm.x).toBeCloseTo(vec.expected.shoulderMm.x, 1);
      expect(fk.shoulderMm.y).toBeCloseTo(vec.expected.shoulderMm.y, 1);
      expect(fk.shoulderMm.z).toBeCloseTo(vec.expected.shoulderMm.z, 1);
      expect(fk.elbowMm.x).toBeCloseTo(vec.expected.elbowMm.x, 1);
      expect(fk.elbowMm.y).toBeCloseTo(vec.expected.elbowMm.y, 1);
      expect(fk.elbowMm.z).toBeCloseTo(vec.expected.elbowMm.z, 1);
      expect(fk.wristMm.x).toBeCloseTo(vec.expected.wristMm.x, 1);
      expect(fk.wristMm.y).toBeCloseTo(vec.expected.wristMm.y, 1);
      expect(fk.wristMm.z).toBeCloseTo(vec.expected.wristMm.z, 1);
      expect(fk.endEffectorMm.x).toBeCloseTo(vec.expected.endEffectorMm.x, 1);
      expect(fk.endEffectorMm.y).toBeCloseTo(vec.expected.endEffectorMm.y, 1);
      expect(fk.endEffectorMm.z).toBeCloseTo(vec.expected.endEffectorMm.z, 1);
      expect(fk.endEffectorMm.y).toBeCloseTo(vec.expected.clearanceZMm, 1);
      expect(fk.horizontalReachMm).toBeCloseTo(vec.expected.horizontalReachMm, 1);
      expect(fk.totalReachMm).toBeCloseTo(vec.expected.totalReachMm, 1);
      expect(fk.withinEnvelope).toBe(vec.expected.withinEnvelope);
      expect(fk.jointTorquesNm.j2).toBeCloseTo(vec.expected.jointTorquesNm.j2, 1);
      expect(fk.peakLoadPct).toBe(vec.expected.peakLoadPct);
    });
  }

  for (const vec of golden.inverseKinematicsVectors) {
    it(`IK golden parity [${vec.id}]`, () => {
      const res = solveInverseKinematics(
        vec.input.targetMm,
        vec.input.toolPitchDeg,
        vec.input.j5Deg,
        vec.input.gripper,
      );
      expect(res.reachable).toBe(vec.expected.reachable);
      expect(res.clamped).toBe(vec.expected.clamped);
      expect(res.angles.j1).toBeCloseTo(vec.expected.angles.j1, 2);
      expect(res.angles.j2).toBeCloseTo(vec.expected.angles.j2, 2);
      expect(res.angles.j3).toBeCloseTo(vec.expected.angles.j3, 2);
      expect(res.angles.j4).toBeCloseTo(vec.expected.angles.j4, 2);
      expect(res.positionErrorMm).toBeCloseTo(vec.expected.positionErrorMm, 1);
      if (vec.expected.reachable) {
        expect(res.positionErrorMm).toBeLessThanOrEqual(5.0);
      }
    });
  }

  it('validates nominal 8-step ISO 6983 G-Code weld program identically', () => {
    const spec = golden.gcodeSafetyVectors.nominalWeldProgram;
    const res = validateGCodeProgram(spec.waypoints as GCodeWaypoint[]);
    expect(res.valid).toBe(spec.expected.valid);
    expect(res.safeToExecute).toBe(spec.expected.safeToExecute);
    expect(res.totalCycleTimeSec).toBeCloseTo(spec.expected.totalCycleTimeSec, 2);
    expect(res.totalPathLengthMm).toBeCloseTo(spec.expected.totalPathLengthMm, 1);
    expect(res.laserOnDurationSec).toBeCloseTo(spec.expected.laserOnDurationSec, 2);
    expect(res.minClearanceZMm).toBeCloseTo(spec.expected.minClearanceZMm, 1);
    expect(res.minClearanceZMm).toBeGreaterThanOrEqual(120.0);
    expect(res.violations.length).toBe(spec.expected.violationCount);
  });

  it('enforces G00 rapid laser-kill safety interlock unconditionally', () => {
    const spec = golden.gcodeSafetyVectors.g00LaserKillInterlock;
    const res = validateGCodeProgram(spec.waypoints as GCodeWaypoint[]);
    expect(res.valid).toBe(spec.expected.valid);
    expect(res.segments.map((s) => s.laserActive)).toEqual(spec.expected.segmentLaserFlags);
    expect(res.laserOnDurationSec).toBe(spec.expected.laserOnDurationSec);
  });

  it('rejects FLOOR_COLLISION under Z < 120.0 mm and INNER_SINGULARITY under R < 180.0 mm', () => {
    const colSpec = golden.gcodeSafetyVectors.floorCollisionGuard;
    const colRes = validateGCodeProgram(colSpec.waypoints as GCodeWaypoint[]);
    expect(colRes.safeToExecute).toBe(false);
    expect(colRes.minClearanceZMm).toBeLessThan(120.0);
    expect(colRes.violations.map((v) => v.code)).toContain('FLOOR_COLLISION');

    const singSpec = golden.gcodeSafetyVectors.innerSingularityGuard;
    const singRes = validateGCodeProgram(singSpec.waypoints as GCodeWaypoint[]);
    expect(singRes.safeToExecute).toBe(false);
    expect(singRes.violations.map((v) => v.code)).toContain('INNER_SINGULARITY');
  });

  for (const vec of golden.oeeIdentityVectors) {
    it(`verifies exact OEE = Availability * Performance * Quality identity [${vec.id}]`, () => {
      const faults: ActiveFaults = {
        'spindle-overheat': vec.faults.spindleOverheat,
        'bearing-crack': vec.faults.bearingCrack,
        'conveyor-jam': vec.faults.conveyorJam,
        'grid-sag': vec.faults.gridSag,
      };
      const res = computeOeeTelemetry(faults, vec.liveQaPassed, vec.liveQaRejected);
      expect(res.availabilityPct).toBeCloseTo(vec.expected.availabilityPct, 2);
      expect(res.performancePct).toBeCloseTo(vec.expected.performancePct, 2);
      expect(res.qualityPct).toBeCloseTo(vec.expected.qualityPct, 2);
      expect(res.oeePct).toBeCloseTo(vec.expected.oeePct, 2);
      const exactProduct = (res.availabilityPct * res.performancePct * res.qualityPct) / 10000;
      expect(Math.abs(exactProduct - vec.expected.oeeExactPct)).toBeLessThan(1e-6);
      expect(res.spindleTempC).toBeCloseTo(vec.expected.spindleTempC, 1);
      expect(res.statusLevel).toBe(vec.expected.statusLevel);
    });
  }

  it('matches ISO 10816-3 RMS severity zone classification across all thresholds', () => {
    for (const v of golden.iso10816ZoneVectors) {
      expect(classifyIso10816Zone(v.rmsVelocityMmS)).toBe(v.expectedZone);
    }
  });

  for (const vec of golden.spcSixSigmaVectors) {
    it(`verifies Six Sigma Cpk and control-chart rules [${vec.id}]`, () => {
      const res = analyzeSpcBatches(vec.batches, vec.targetMm, vec.toleranceMm);
      expect(res.grandMeanMm).toBeCloseTo(vec.expected.grandMeanMm, 4);
      expect(res.averageRangeMm).toBeCloseTo(vec.expected.averageRangeMm, 4);
      expect(res.cp).toBeCloseTo(vec.expected.cp, 2);
      expect(res.cpk).toBeCloseTo(vec.expected.cpk, 2);
      expect(res.inControl).toBe(vec.expected.inControl);
      expect(res.capabilityStatus).toBe(vec.expected.capabilityStatus);
      expect(res.violations.map((v) => v.ruleCode)).toEqual(vec.expected.violationCodes);
    });
  }

  it('verifies Weibull RUL monotonicity and optimal PM cost minimization', () => {
    for (const asset of golden.weibullReliabilityVectors.assets) {
      const res = analyzeWeibullMaintenance({
        ...asset.input,
        assetId: asset.input.assetId as WeibullAssetId,
      });
      expect(res.reliabilityPct).toBeCloseTo(asset.expected.reliabilityPct, 2);
      expect(res.mtbfHours).toBe(asset.expected.mtbfHours);
      expect(res.medianRulHours).toBe(asset.expected.medianRulHours);
      expect(res.optimalPmIntervalHours).toBe(asset.expected.optimalPmIntervalHours);
      expect(res.optimalCostPerHrUsd).toBeCloseTo(asset.expected.optimalCostPerHrUsd, 3);
      expect(res.optimalCostPerHrUsd).toBeLessThan(res.reactiveCostPerHrUsd);
      expect(res.pmActionStatus).toBe(asset.expected.pmActionStatus);
    }

    const sweep = golden.weibullReliabilityVectors.monotonicitySweep;
    for (let i = 0; i < sweep.points.length; i += 1) {
      const pt = sweep.points[i];
      const r = weibullReliability(pt.hours, sweep.etaScaleHours, sweep.betaShape);
      const rul = weibullConditionalMedianRul(pt.hours, sweep.etaScaleHours, sweep.betaShape);
      expect(r).toBeCloseTo(pt.reliability, 5);
      expect(rul).toBeCloseTo(pt.medianRulHours, 2);
      if (i > 0) {
        expect(r).toBeLessThan(sweep.points[i - 1].reliability);
        expect(rul).toBeLessThan(sweep.points[i - 1].medianRulHours);
      }
    }
  });

  it('verifies ISO 50001 BESS 24h energy conservation and EVN peak shaving', () => {
    const res = optimizeIso50001Bess(golden.iso50001BessVector.input);
    const exp = golden.iso50001BessVector.expected;
    expect(res.dailyLoadKwh).toBeCloseTo(exp.dailyLoadKwh, 1);
    expect(res.dailySolarGenKwh).toBeCloseTo(exp.dailySolarGenKwh, 1);
    expect(Math.abs(res.energyBalanceResidualKwh)).toBeLessThan(1e-3);
    expect(res.minSocPct).toBeGreaterThanOrEqual(10.0);
    expect(res.maxSocPct).toBeLessThanOrEqual(100.0);
    expect(res.monthlySavingsVnd).toBe(exp.monthlySavingsVnd);
    expect(res.peakDemandShavingKw).toBeCloseTo(exp.peakDemandShavingKw, 1);
  });
});
