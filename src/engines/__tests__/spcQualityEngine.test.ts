import { describe, expect, it } from 'vitest';
import {
  analyzeSpcBatches,
  applyCncOffsetAutoCompensation,
  DEFAULT_SPC_SIMULATION_OPTIONS,
  erfcApprox,
  generateSpcProductionBatches,
  normalUpperTail,
  runSpcSimulation,
  SPC_DEFAULT_BATCH_COUNT,
  SPC_DEFAULT_SUBGROUP_SIZE,
  SPC_DEFAULT_TARGET_MM,
  SPC_DEFAULT_TOLERANCE_MM,
  SPC_THERMAL_EXPANSION_PRESET_UM,
  SPC_TOOL_WEAR_PRESET_UM,
} from '../spcQualityEngine';

describe('Six Sigma SPC Quality Engine (X-Bar & R + Cp/Cpk)', () => {
  it('generates exactly 30 production batches of n=5 samples around 25.000mm +/- 0.025mm', () => {
    const batches = generateSpcProductionBatches();
    expect(batches).toHaveLength(SPC_DEFAULT_BATCH_COUNT);
    for (let i = 0; i < batches.length; i += 1) {
      expect(batches[i].batchNumber).toBe(i + 1);
      expect(batches[i].samples).toHaveLength(SPC_DEFAULT_SUBGROUP_SIZE);
      for (const s of batches[i].samples) {
        expect(s).toBeGreaterThan(24.975);
        expect(s).toBeLessThan(25.025);
      }
    }
  });

  it('achieves nominal baseline Cp=1.68, Cpk=1.68, world-class capability, < 5 DPMO, and zero OOC alerts', () => {
    const res = runSpcSimulation();
    expect(res.targetMm).toBe(SPC_DEFAULT_TARGET_MM);
    expect(res.uslMm).toBe(25.025);
    expect(res.lslMm).toBe(24.975);
    expect(res.cp).toBeCloseTo(1.68, 1);
    expect(res.cpk).toBeCloseTo(1.68, 1);
    expect(res.cpk).toBeGreaterThanOrEqual(1.65);
    expect(res.sigmaLevel).toBeGreaterThanOrEqual(5.0);
    expect(res.expectedDpmo).toBeLessThan(5);
    expect(res.inControl).toBe(true);
    expect(res.violations).toHaveLength(0);
    expect(res.capabilityStatus).toBe('world-class');
    expect(res.batches.every((b) => !b.outOfControl)).toBe(true);
  });

  it('drops Cpk from 1.68 to ~0.84 and triggers WE-1, WE-2 & NELSON-3 when Tool Wear Drift is injected', () => {
    const nominal = runSpcSimulation();
    const drifted = runSpcSimulation({ toolWearDriftUm: SPC_TOOL_WEAR_PRESET_UM });

    expect(nominal.cpk).toBeGreaterThanOrEqual(1.65);
    expect(drifted.cpk).toBeCloseTo(0.84, 1);
    expect(drifted.cpk).toBeLessThan(0.95);
    expect(drifted.cp).toBeGreaterThan(drifted.cpk);
    expect(drifted.expectedDpmo).toBeGreaterThan(3_000);
    expect(drifted.inControl).toBe(false);
    expect(drifted.capabilityStatus).toBe('incapable');

    const codes = drifted.violations.map((v) => v.ruleCode);
    expect(codes).toContain('WE-1');
    expect(codes).toContain('WE-2');
    expect(codes).toContain('NELSON-3');

    const redDots = drifted.batches.filter((b) => b.outOfControl);
    expect(redDots.length).toBeGreaterThanOrEqual(8);
    expect(drifted.recommendedOffsetMm).toBeLessThan(0);
    expect(drifted.recommendedGCodeOffset).toMatch(/^G10 L10 P01 R-0\.0\d{3}$/);
  });

  it('degrades both Cp and Cpk and raises OOC alerts when Spindle Thermal Expansion is injected', () => {
    const nominal = runSpcSimulation();
    const thermal = runSpcSimulation({ spindleThermalUm: SPC_THERMAL_EXPANSION_PRESET_UM });

    expect(thermal.cp).toBeLessThan(nominal.cp - 0.25);
    expect(thermal.cpk).toBeLessThan(0.95);
    expect(thermal.averageRangeMm).toBeGreaterThan(nominal.averageRangeMm * 1.15);
    expect(thermal.expectedDpmo).toBeGreaterThan(3_000);
    expect(thermal.inControl).toBe(false);
    expect(thermal.violations.length).toBeGreaterThanOrEqual(2);
  });

  it('restores Cpk >= 1.65 and clears all Western Electric alerts upon CNC Offset Auto-Compensation', () => {
    const driftedOpts = {
      ...DEFAULT_SPC_SIMULATION_OPTIONS,
      toolWearDriftUm: SPC_TOOL_WEAR_PRESET_UM,
      spindleThermalUm: 8,
    };
    const before = runSpcSimulation(driftedOpts);
    expect(before.cpk).toBeLessThan(0.8);
    expect(before.inControl).toBe(false);

    const comp = applyCncOffsetAutoCompensation(driftedOpts, before);
    expect(comp.appliedOffsetMm).toBeLessThan(0);
    expect(comp.gcodeCommand).toContain('G10 L10 P01');

    const after = runSpcSimulation(comp.nextOptions);
    expect(after.cpk).toBeGreaterThanOrEqual(1.65);
    expect(after.inControl).toBe(true);
    expect(after.violations).toHaveLength(0);
    expect(after.expectedDpmo).toBeLessThan(5);
  });

  it('shifts grandMean symmetrically when manual CNC offset compensation is applied', () => {
    const base = runSpcSimulation();
    const shifted = runSpcSimulation({ cncOffsetCompensationUm: -10 });
    expect(shifted.grandMeanMm - base.grandMeanMm).toBeCloseTo(-0.01, 4);
    expect(shifted.cp).toBeCloseTo(base.cp, 2);
    expect(shifted.cpk).toBeLessThan(base.cpk);
  });

  it('detects Western Electric Rule 1 specifically for a single 3-sigma outlier spike', () => {
    const batches = generateSpcProductionBatches();
    // Inject a sharp single-batch excursion at batch #15
    batches[14] = {
      batchNumber: 15,
      samples: [25.016, 25.017, 25.018, 25.019, 25.020],
    };
    const res = analyzeSpcBatches(batches);
    const we1 = res.violations.find((v) => v.ruleCode === 'WE-1');
    expect(we1).toBeDefined();
    expect(we1?.batchNumbers).toContain(15);
    expect(res.batches[14].outOfControl).toBe(true);
  });

  it('detects Western Electric Rule 2 for exactly 8 consecutive points below grand mean', () => {
    const batches = Array.from({ length: 16 }, (_, i) => {
      const mean = i < 8 ? 24.998 : 25.002;
      return {
        batchNumber: i + 1,
        samples: [mean - 0.004, mean - 0.002, mean, mean + 0.002, mean + 0.004],
      };
    });
    const res = analyzeSpcBatches(batches);
    const we2 = res.violations.find((v) => v.ruleCode === 'WE-2');
    expect(we2).toBeDefined();
    expect(we2?.batchNumbers.length).toBeGreaterThanOrEqual(8);
  });

  it('detects Nelson Rule 3 for 6 consecutive monotonically decreasing batch means', () => {
    const means = [
      25.000, 25.001, 24.999, 25.000,
      25.004, 25.003, 25.002, 25.001, 25.000, 24.999, // 6 strictly decreasing points (#5..#10)
      25.001, 24.999,
    ];
    const batches = means.map((m, i) => ({
      batchNumber: i + 1,
      samples: [m - 0.004, m - 0.002, m, m + 0.002, m + 0.004],
    }));
    const res = analyzeSpcBatches(batches);
    const n3 = res.violations.find((v) => v.ruleCode === 'NELSON-3');
    expect(n3).toBeDefined();
    expect(n3?.batchNumbers).toEqual([5, 6, 7, 8, 9, 10]);
  });

  it('computes accurate erfcApprox and normalUpperTail probabilities for 0, 1.96, and 3.0 sigma', () => {
    expect(erfcApprox(0)).toBeCloseTo(1.0, 5);
    expect(normalUpperTail(0)).toBeCloseTo(0.5, 5);
    expect(normalUpperTail(1.96)).toBeCloseTo(0.025, 3);
    expect(normalUpperTail(3.0)).toBeCloseTo(0.00135, 4);
  });

  it('supports variable subgroup sizes (n=3 and n=8) with exact AIAG constants', () => {
    const res3 = runSpcSimulation({ batchCount: 15, subgroupSize: 3 });
    const res8 = runSpcSimulation({ batchCount: 15, subgroupSize: 8 });
    expect(res3.subgroupSize).toBe(3);
    expect(res8.subgroupSize).toBe(8);
    expect(res3.uclXMm).toBeGreaterThan(res3.grandMeanMm);
    expect(res8.lclRMm).toBeGreaterThan(0); // D3 > 0 for n >= 7
  });

  it('computes X-Bar and R control limits satisfying LCL < CL < UCL and LCL_R <= R_bar < UCL_R', () => {
    const res = runSpcSimulation();
    expect(res.lclXMm).toBeLessThan(res.grandMeanMm);
    expect(res.grandMeanMm).toBeLessThan(res.uclXMm);
    expect(res.lclRMm).toBeLessThanOrEqual(res.averageRangeMm);
    expect(res.averageRangeMm).toBeLessThan(res.uclRMm);
  });

  it('throws clear validation errors on invalid batch count, tolerance, or mismatched subgroup sizes', () => {
    const singleBatch = [{ batchNumber: 1, samples: [25, 25, 25, 25, 25] }];
    expect(() => analyzeSpcBatches(singleBatch)).toThrow(/At least 2/);

    const validBatches = generateSpcProductionBatches({ batchCount: 5 });
    expect(() => analyzeSpcBatches(validBatches, 25, 0)).toThrow(/positive/);

    const mismatched = [
      { batchNumber: 1, samples: [25, 25, 25, 25, 25] },
      { batchNumber: 2, samples: [25, 25, 25] },
    ];
    expect(() => analyzeSpcBatches(mismatched)).toThrow(/expected n=5/);
  });

  it('verifies tighter tolerance strictly lowers Cp and Cpk proportionally', () => {
    const standard = runSpcSimulation({ toleranceMm: SPC_DEFAULT_TOLERANCE_MM });
    const halfTol = runSpcSimulation({ toleranceMm: SPC_DEFAULT_TOLERANCE_MM / 2 });
    expect(halfTol.cp).toBeCloseTo(standard.cp / 2, 1);
    expect(halfTol.cpk).toBeCloseTo(standard.cpk / 2, 1);
  });

  it('keeps Pp/Ppk consistent with Cp/Cpk when process is statistically stable', () => {
    const res = runSpcSimulation();
    expect(Math.abs(res.cp - res.pp)).toBeLessThan(0.35);
    expect(res.yieldPct).toBeGreaterThan(99.99);
  });
});
