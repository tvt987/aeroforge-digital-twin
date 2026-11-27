import type {
  SpcAnalysisResult,
  SpcBatchInput,
  SpcBatchPoint,
  SpcCapabilityStatus,
  SpcRuleCode,
  SpcRuleViolation,
  SpcSimulationOptions,
} from '../types/factory';

export const SPC_DEFAULT_PART_NUMBER = 'AF-HSG-2500-A1';
export const SPC_DEFAULT_TARGET_MM = 25.0;
export const SPC_DEFAULT_TOLERANCE_MM = 0.025;
export const SPC_DEFAULT_BATCH_COUNT = 30;
export const SPC_DEFAULT_SUBGROUP_SIZE = 5;
export const SPC_TOOL_WEAR_PRESET_UM = 18;
export const SPC_THERMAL_EXPANSION_PRESET_UM = 16;

export const DEFAULT_SPC_SIMULATION_OPTIONS: SpcSimulationOptions = {
  targetMm: SPC_DEFAULT_TARGET_MM,
  toleranceMm: SPC_DEFAULT_TOLERANCE_MM,
  toolWearDriftUm: 0,
  spindleThermalUm: 0,
  cncOffsetCompensationUm: 0,
  batchCount: SPC_DEFAULT_BATCH_COUNT,
  subgroupSize: SPC_DEFAULT_SUBGROUP_SIZE,
};

interface SubgroupConstants {
  a2: number;
  d3: number;
  d4: number;
  d2: number;
}

/**
 * Standard AIAG / ASTM E2587 X-Bar & R control-chart factors by subgroup size n (2..10).
 */
export const SPC_SUBGROUP_CONSTANTS: Record<number, SubgroupConstants> = {
  2: { a2: 1.88, d3: 0, d4: 3.267, d2: 1.128 },
  3: { a2: 1.023, d3: 0, d4: 2.574, d2: 1.693 },
  4: { a2: 0.729, d3: 0, d4: 2.282, d2: 2.059 },
  5: { a2: 0.577, d3: 0, d4: 2.114, d2: 2.326 },
  6: { a2: 0.483, d3: 0, d4: 2.004, d2: 2.534 },
  7: { a2: 0.419, d3: 0.076, d4: 1.924, d2: 2.704 },
  8: { a2: 0.373, d3: 0.136, d4: 1.864, d2: 2.847 },
  9: { a2: 0.337, d3: 0.184, d4: 1.816, d2: 2.97 },
  10: { a2: 0.308, d3: 0.223, d4: 1.777, d2: 3.078 },
};

// Deterministic zero-mean batch-mean residuals (mm) calibrated so nominal runs stay
// well inside +/-3 sigma with zero Western Electric / Nelson runs or monotonic streaks.
const BASE_BATCH_MEAN_OFFSETS_MM: readonly number[] = [
  0.00024, -0.00028, 0.00016, -0.00018, 0.00029,
  -0.00014, -0.00022, 0.00026, -0.00019, 0.00018,
  -0.00025, 0.00021, 0.00015, -0.00027, 0.00019,
  -0.00016, 0.00027, -0.00023, 0.00014, -0.00017,
  0.00023, -0.00021, 0.00018, -0.00024, 0.00022,
  -0.00015, -0.00019, 0.00025, -0.00022, 0.00017,
];

// Deterministic subgroup range multipliers averaging 1.000 (within [0.89, 1.11]).
const BASE_RANGE_MULTIPLIERS: readonly number[] = [
  0.96, 1.04, 0.92, 1.06, 1.01,
  0.95, 1.08, 0.94, 1.03, 0.98,
  1.05, 0.93, 1.02, 0.97, 1.07,
  0.91, 1.04, 0.99, 1.06, 0.95,
  1.02, 0.96, 1.05, 0.93, 1.01,
  1.08, 0.94, 1.03, 0.97, 1.0,
];

// Normalized within-subgroup sample offsets for n=5 (mean = 0, range = 1.000, realistic Gaussian spread).
const NORMALIZED_SAMPLE_TEMPLATE_5: readonly number[] = [-0.5, -0.32, 0.0, 0.32, 0.5];

function roundTo(val: number, decimals: number): number {
  const factor = Math.pow(10, decimals);
  return Math.round(val * factor) / factor;
}

/**
 * Complementary error function erfc(x) using Abramowitz & Stegun formula 7.1.26
 * (max absolute error < 1.5e-7). Used for exact two-sided Six Sigma DPMO computation.
 */
export function erfcApprox(x: number): number {
  const absX = Math.abs(x);
  const t = 1 / (1 + 0.3275911 * absX);
  const poly =
    t *
    (0.254829592 +
      t *
        (-0.284496736 +
          t * (1.421413741 + t * (-1.453152027 + t * 1.061405429))));
  const res = poly * Math.exp(-absX * absX);
  return x >= 0 ? res : 2 - res;
}

/**
 * Standard normal upper tail probability P(Z > z) = 0.5 * erfc(z / sqrt(2)).
 */
export function normalUpperTail(z: number): number {
  return 0.5 * erfcApprox(z / Math.SQRT2);
}

/**
 * Generates deterministic CNC optical inspection batches (default: 30 batches x 5 samples)
 * around Target 25.000 mm +/- 0.025 mm, modeling progressive carbide tool-wear drift,
 * spindle thermal expansion, and CNC G10 tool-offset compensation.
 */
export function generateSpcProductionBatches(
  options: Partial<SpcSimulationOptions> = {},
): SpcBatchInput[] {
  const targetMm = options.targetMm ?? SPC_DEFAULT_TARGET_MM;
  const toolWearDriftUm = Math.max(0, options.toolWearDriftUm ?? 0);
  const spindleThermalUm = Math.max(0, options.spindleThermalUm ?? 0);
  const cncOffsetUm = options.cncOffsetCompensationUm ?? 0;
  const batchCount = Math.max(2, Math.round(options.batchCount ?? SPC_DEFAULT_BATCH_COUNT));
  const subgroupSize = Math.min(
    10,
    Math.max(2, Math.round(options.subgroupSize ?? SPC_DEFAULT_SUBGROUP_SIZE)),
  );

  // Calibrated nominal mean subgroup range = 0.01152 mm -> sigmaWithin = 0.004953 mm -> Cp = 1.68
  const baseRangeMm = 0.01152;
  const wearRangeFactor = 1 + (toolWearDriftUm / 1000) * 6.5;
  const thermalRangeFactor = 1 + (spindleThermalUm / 1000) * 16.0;
  const offsetMm = cncOffsetUm / 1000;

  const batches: SpcBatchInput[] = [];

  for (let i = 0; i < batchCount; i += 1) {
    const p = batchCount > 1 ? i / (batchCount - 1) : 0;
    const baseMeanOffset = BASE_BATCH_MEAN_OFFSETS_MM[i % BASE_BATCH_MEAN_OFFSETS_MM.length];
    const rangeMult = BASE_RANGE_MULTIPLIERS[i % BASE_RANGE_MULTIPLIERS.length];

    // Progressive Taylor flank-wear drift curve (accelerates over final 12 batches)
    const wearShiftMm =
      toolWearDriftUm > 0
        ? (toolWearDriftUm / 1000) * (0.27 + 0.95 * Math.pow(p, 1.85))
        : 0;

    // Spindle thermal growth step + asymptotic warm-up excursion
    const thermalShiftMm =
      spindleThermalUm > 0
        ? (spindleThermalUm / 1000) * (0.32 + 0.72 * (1 - Math.exp(-p * 3.4)))
        : 0;

    const batchCenterMm =
      targetMm + baseMeanOffset + wearShiftMm + thermalShiftMm + offsetMm;

    const batchRangeMm = baseRangeMm * rangeMult * wearRangeFactor * thermalRangeFactor;

    const samples: number[] = [];
    if (subgroupSize === 5) {
      for (let s = 0; s < 5; s += 1) {
        const val = batchCenterMm + NORMALIZED_SAMPLE_TEMPLATE_5[s] * batchRangeMm;
        samples.push(roundTo(val, 5));
      }
    } else {
      for (let s = 0; s < subgroupSize; s += 1) {
        const frac = -0.5 + s / (subgroupSize - 1);
        samples.push(roundTo(batchCenterMm + frac * batchRangeMm, 5));
      }
    }

    batches.push({
      batchNumber: i + 1,
      samples,
    });
  }

  return batches;
}

/**
 * Performs exact Six Sigma Statistical Process Control (X-Bar & R) analysis,
 * Process Capability (Cp, Cpk, Pp, Ppk), Sigma Level, Expected DPMO, and
 * Western Electric / Nelson Out-of-Control rule detection.
 */
export function analyzeSpcBatches(
  batches: readonly SpcBatchInput[],
  targetMm: number = SPC_DEFAULT_TARGET_MM,
  toleranceMm: number = SPC_DEFAULT_TOLERANCE_MM,
  partNumber: string = SPC_DEFAULT_PART_NUMBER,
): SpcAnalysisResult {
  if (batches.length < 2) {
    throw new Error('At least 2 production batches are required for SPC analysis.');
  }
  if (!Number.isFinite(toleranceMm) || toleranceMm <= 0) {
    throw new Error('Tolerance must be a positive finite number.');
  }

  const subgroupSize = batches[0].samples.length;
  const constants = SPC_SUBGROUP_CONSTANTS[subgroupSize];
  if (!constants) {
    throw new Error(`Unsupported subgroup size n=${subgroupSize}. Supported range: 2..10.`);
  }

  const uslMm = roundTo(targetMm + toleranceMm, 5);
  const lslMm = roundTo(targetMm - toleranceMm, 5);

  const rawPoints = batches.map((batch) => {
    if (batch.samples.length !== subgroupSize) {
      throw new Error(
        `Batch ${batch.batchNumber} has ${batch.samples.length} samples; expected n=${subgroupSize}.`,
      );
    }
    let sum = 0;
    let minVal = Infinity;
    let maxVal = -Infinity;
    for (const v of batch.samples) {
      sum += v;
      if (v < minVal) minVal = v;
      if (v > maxVal) maxVal = v;
    }
    return {
      batchNumber: batch.batchNumber,
      samples: [...batch.samples],
      xBarMm: sum / subgroupSize,
      rangeMm: maxVal - minVal,
    };
  });

  const grandMean =
    rawPoints.reduce((acc, p) => acc + p.xBarMm, 0) / rawPoints.length;
  const averageRange =
    rawPoints.reduce((acc, p) => acc + p.rangeMm, 0) / rawPoints.length;

  const sigmaWithin = Math.max(1e-6, averageRange / constants.d2);

  // Overall sample standard deviation across all individual parts (for Pp / Ppk)
  const allSamples = rawPoints.flatMap((p) => p.samples);
  const varianceOverall =
    allSamples.reduce((acc, v) => acc + (v - grandMean) * (v - grandMean), 0) /
    Math.max(1, allSamples.length - 1);
  const sigmaOverall = Math.max(1e-6, Math.sqrt(varianceOverall));

  const uclX = grandMean + constants.a2 * averageRange;
  const lclX = grandMean - constants.a2 * averageRange;
  const uclR = constants.d4 * averageRange;
  const lclR = constants.d3 * averageRange;

  const cp = (uslMm - lslMm) / (6 * sigmaWithin);
  const cpu = (uslMm - grandMean) / (3 * sigmaWithin);
  const cpl = (grandMean - lslMm) / (3 * sigmaWithin);
  const cpk = Math.min(cpu, cpl);

  const pp = (uslMm - lslMm) / (6 * sigmaOverall);
  const ppk = Math.min(
    (uslMm - grandMean) / (3 * sigmaOverall),
    (grandMean - lslMm) / (3 * sigmaOverall),
  );

  const sigmaLevel = Math.min(6, Math.max(0, 3 * cpk));

  // Two-sided expected defect rate using effective short-term sigma
  const zUpper = (uslMm - grandMean) / sigmaWithin;
  const zLower = (grandMean - lslMm) / sigmaWithin;
  const defectProb = Math.min(1, Math.max(0, normalUpperTail(zUpper) + normalUpperTail(zLower)));
  const expectedDpmo = Math.round(defectProb * 1_000_000 * 10) / 10;
  const yieldPct = roundTo((1 - defectProb) * 100, 4);

  // Western Electric / Nelson Out-of-Control Rules
  const violatedByIndex: Set<SpcRuleCode>[] = rawPoints.map(() => new Set<SpcRuleCode>());
  const violations: SpcRuleViolation[] = [];

  // Rule WE-1: 1 or more points beyond +/- 3 sigma (UCL_X / LCL_X / UCL_R)
  const we1Batches: number[] = [];
  rawPoints.forEach((pt, idx) => {
    if (pt.xBarMm > uclX || pt.xBarMm < lclX || pt.rangeMm > uclR) {
      we1Batches.push(pt.batchNumber);
      violatedByIndex[idx].add('WE-1');
    }
  });
  if (we1Batches.length > 0) {
    violations.push({
      ruleCode: 'WE-1',
      ruleNameEn: 'Western Electric Rule 1 (> 3 Sigma Limit)',
      ruleNameVi: 'Luật Western Electric 1 (Vượt Giới Hạn 3 Sigma)',
      severity: 'critical',
      batchNumbers: we1Batches,
      descriptionEn: `${we1Batches.length} batch(es) exceeded X-Bar/R 3-sigma control limits (UCL ${uclX.toFixed(4)} mm / LCL ${lclX.toFixed(4)} mm).`,
      descriptionVi: `${we1Batches.length} lô vượt ngưỡng kiểm soát 3-sigma (UCL ${uclX.toFixed(4)} mm / LCL ${lclX.toFixed(4)} mm).`,
    });
  }

  // Rule WE-2: 8 consecutive points on the same side of centerline (grandMean)
  const we2BatchSet = new Set<number>();
  let runSide = 0; // 1 = above, -1 = below
  let runStart = 0;
  for (let i = 0; i <= rawPoints.length; i += 1) {
    const side =
      i < rawPoints.length
        ? rawPoints[i].xBarMm > grandMean
          ? 1
          : rawPoints[i].xBarMm < grandMean
            ? -1
            : 0
        : 0;
    if (side !== 0 && side === runSide) {
      continue;
    }
    const runLen = i - runStart;
    if (runSide !== 0 && runLen >= 8) {
      for (let k = runStart; k < i; k += 1) {
        we2BatchSet.add(rawPoints[k].batchNumber);
        violatedByIndex[k].add('WE-2');
      }
    }
    runSide = side;
    runStart = i;
  }
  if (we2BatchSet.size > 0) {
    const we2List = Array.from(we2BatchSet).sort((a, b) => a - b);
    violations.push({
      ruleCode: 'WE-2',
      ruleNameEn: 'Western Electric Rule 2 (8+ Same Side of CL)',
      ruleNameVi: 'Luật Western Electric 2 (8+ Lô Lệch Một Phía CL)',
      severity: 'warning',
      batchNumbers: we2List,
      descriptionEn: `Sustained mean shift detected across ${we2List.length} batches on one side of grand mean (${grandMean.toFixed(4)} mm).`,
      descriptionVi: `Phát hiện dịch chuyển tâm gia công kéo dài trên ${we2List.length} lô nằm cùng một phía đường tâm (${grandMean.toFixed(4)} mm).`,
    });
  }

  // Rule NELSON-3: 6 consecutive points monotonically increasing or decreasing (tool-wear drift)
  const nelson3BatchSet = new Set<number>();
  let trendDir = 0; // 1 = increasing, -1 = decreasing
  let trendStart = 0;
  for (let i = 1; i <= rawPoints.length; i += 1) {
    const dir =
      i < rawPoints.length
        ? rawPoints[i].xBarMm > rawPoints[i - 1].xBarMm + 1e-6
          ? 1
          : rawPoints[i].xBarMm < rawPoints[i - 1].xBarMm - 1e-6
            ? -1
            : 0
        : 0;
    if (dir !== 0 && dir === trendDir) {
      continue;
    }
    const streakCount = i - trendStart;
    if (trendDir !== 0 && streakCount >= 6) {
      for (let k = trendStart; k < i; k += 1) {
        nelson3BatchSet.add(rawPoints[k].batchNumber);
        violatedByIndex[k].add('NELSON-3');
      }
    }
    trendDir = dir;
    trendStart = dir !== 0 ? i - 1 : i;
  }
  if (nelson3BatchSet.size > 0) {
    const n3List = Array.from(nelson3BatchSet).sort((a, b) => a - b);
    violations.push({
      ruleCode: 'NELSON-3',
      ruleNameEn: 'Nelson Rule 3 (6+ Point Monotonic Tool-Wear Drift)',
      ruleNameVi: 'Luật Nelson 3 (6+ Lô Trượt Đơn Điệu Do Mòn Dao)',
      severity: 'critical',
      batchNumbers: n3List,
      descriptionEn: `Monotonic dimensional trend detected across batches #${n3List[0]}..#${n3List[n3List.length - 1]} indicating progressive carbide flank wear.`,
      descriptionVi: `Xu hướng trôi kích thước đơn điệu liên tục từ lô #${n3List[0]} đến #${n3List[n3List.length - 1]} cảnh báo mòn lưỡi dao hợp kim.`,
    });
  }

  const batchPoints: SpcBatchPoint[] = rawPoints.map((pt, idx) => {
    const rules = Array.from(violatedByIndex[idx]);
    return {
      batchNumber: pt.batchNumber,
      samples: pt.samples,
      xBarMm: roundTo(pt.xBarMm, 5),
      rangeMm: roundTo(pt.rangeMm, 5),
      outOfControl: rules.length > 0,
      violatedRules: rules,
    };
  });

  const capabilityStatus: SpcCapabilityStatus =
    cpk >= 1.67
      ? 'world-class'
      : cpk >= 1.33
        ? 'capable'
        : cpk >= 1.0
          ? 'marginal'
          : 'incapable';

  const recommendedOffsetMm = roundTo(targetMm - grandMean, 4);
  const offsetSign = recommendedOffsetMm >= 0 ? '+' : '';
  const recommendedGCodeOffset = `G10 L10 P01 R${offsetSign}${recommendedOffsetMm.toFixed(4)}`;

  return {
    partNumber,
    targetMm: roundTo(targetMm, 4),
    toleranceMm: roundTo(toleranceMm, 4),
    uslMm: roundTo(uslMm, 4),
    lslMm: roundTo(lslMm, 4),
    batchCount: batches.length,
    subgroupSize,
    grandMeanMm: roundTo(grandMean, 5),
    averageRangeMm: roundTo(averageRange, 5),
    sigmaWithinMm: roundTo(sigmaWithin, 5),
    sigmaOverallMm: roundTo(sigmaOverall, 5),
    uclXMm: roundTo(uclX, 5),
    lclXMm: roundTo(lclX, 5),
    uclRMm: roundTo(uclR, 5),
    lclRMm: roundTo(lclR, 5),
    cp: roundTo(cp, 2),
    cpk: roundTo(cpk, 2),
    pp: roundTo(pp, 2),
    ppk: roundTo(ppk, 2),
    sigmaLevel: roundTo(sigmaLevel, 2),
    expectedDpmo,
    yieldPct,
    inControl: violations.length === 0,
    capabilityStatus,
    recommendedOffsetMm,
    recommendedGCodeOffset,
    violations,
    batches: batchPoints,
  };
}

/**
 * Convenience helper combining deterministic batch generation + full SPC analysis.
 */
export function runSpcSimulation(
  options: Partial<SpcSimulationOptions> = {},
): SpcAnalysisResult {
  const merged: SpcSimulationOptions = {
    ...DEFAULT_SPC_SIMULATION_OPTIONS,
    ...options,
  };
  const batches = generateSpcProductionBatches(merged);
  return analyzeSpcBatches(batches, merged.targetMm, merged.toleranceMm);
}

/**
 * Computes automated CNC wear offset compensation resetting tool wear and thermal drift.
 */
export function applyCncOffsetAutoCompensation(
  current: SpcSimulationOptions,
  analysis: SpcAnalysisResult,
): {
  nextOptions: SpcSimulationOptions;
  appliedOffsetMm: number;
  gcodeCommand: string;
} {
  return {
    nextOptions: {
      ...current,
      toolWearDriftUm: 0,
      spindleThermalUm: 0,
      cncOffsetCompensationUm: 0,
    },
    appliedOffsetMm: analysis.recommendedOffsetMm,
    gcodeCommand: analysis.recommendedGCodeOffset,
  };
}
