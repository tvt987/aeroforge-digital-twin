import type {
  Iso50001BessInput,
  Iso50001BessResult,
  Iso50001HourlyPoint,
  Iso50001TariffTier,
  WeibullAssetId,
  WeibullAssetPreset,
  WeibullDualCurvePoint,
  WeibullMaintenanceInput,
  WeibullMaintenanceResult,
  WeibullPmActionStatus,
} from '../types/factory';

// ============================================================================
// CONSTANTS — WEIBULL RELIABILITY & ISO 50001 VIETNAM EVN 3-TIER BESS STUDIO
// ============================================================================

export const USD_EXCHANGE_RATE_VND = 25_400;
export const DEFAULT_ANNUAL_OPERATING_HOURS = 6_240; // 3-shift x 260 days (24h x 260d)

/**
 * Official Vietnam EVN 3-Tier Industrial Production Tariff (22kV medium voltage, VND/kWh).
 * - Off-Peak:    22:00 - 04:00 (1,146 VND/kWh)
 * - Normal:      04:00 - 09:30, 11:30 - 17:00, 20:00 - 22:00 (1,738 VND/kWh)
 * - Super-Peak:  09:30 - 11:30 & 17:00 - 20:00 (3,171 VND/kWh)
 */
export const ISO50001_EVN_TARIFF_VND_KWH = {
  offPeak: 1_146,
  normal: 1_738,
  superPeak: 3_171,
} as const;

export const ISO50001_MIN_SOC_PCT = 10.0;
export const ISO50001_MAX_SOC_PCT = 100.0;
export const ISO50001_WORKING_DAYS_PER_MONTH = 26;
export const ISO50001_WORKING_DAYS_PER_YEAR = 312;
export const ISO50001_GRID_CO2_KG_PER_KWH = 0.6766; // Vietnam MONRE Scope-2 grid factor
export const ISO50001_PEAKER_CO2_DELTA_KG_PER_KWH = 0.14; // Marginal peak thermal vs off-peak baseload
export const ISO50001_SOLAR_CAPEX_VND_PER_KWP = 13_800_000;
export const ISO50001_BESS_CAPEX_VND_PER_KWH = 4_500_000; // 2026 turnkey industrial LFP BESS (~$177/kWh)

export const WEIBULL_ASSET_PRESETS: readonly WeibullAssetPreset[] = [
  {
    id: 'cnc-spindle-bearing',
    code: 'CNC-01',
    nameEn: 'CNC-01 Spindle Bearing',
    nameVi: 'Ổ Bi Trục Chính CNC-01',
    componentSpecEn: 'SKF 7014-CD/P4A Hybrid Ceramic Angular Contact',
    componentSpecVi: 'SKF 7014-CD/P4A Bạc Đạn Gốm Tiếp Xúc Góc',
    operatingHours: 3_200,
    betaShape: 2.6,
    etaScaleHours: 9_000,
    mttrHours: 8.0,
    plannedPmHours: 2.0,
    unplannedDowntimeCostPerHrUsd: 1_850,
    plannedPmCostUsd: 1_800,
  },
  {
    id: 'robot-harmonic-drive',
    code: 'ROB-6A',
    nameEn: 'Robot-6A Harmonic Drive',
    nameVi: 'Hộp Giảm Tốc Harmonic Robot-6A',
    componentSpecEn: 'CSF-32-100 Zero-Backlash Strain Wave Reducer',
    componentSpecVi: 'CSF-32-100 Hộp Số Sóng Biến Dạng Không Độ Rơ',
    operatingHours: 4_800,
    betaShape: 2.2,
    etaScaleHours: 12_500,
    mttrHours: 10.0,
    plannedPmHours: 2.5,
    unplannedDowntimeCostPerHrUsd: 2_200,
    plannedPmCostUsd: 2_950,
  },
  {
    id: 'hydraulic-servo-press',
    code: 'HYD-03',
    nameEn: 'Hydraulic Servo Press',
    nameVi: 'Máy Ép Thủy Lực Servo',
    componentSpecEn: 'Rexroth 4WRPEH Proportional Servo Valve & Seal Pack',
    componentSpecVi: 'Van Tỷ Lệ Servo Rexroth 4WRPEH & Bộ Phớt Áp Cao',
    operatingHours: 2_600,
    betaShape: 3.1,
    etaScaleHours: 7_200,
    mttrHours: 12.0,
    plannedPmHours: 3.0,
    unplannedDowntimeCostPerHrUsd: 2_600,
    plannedPmCostUsd: 2_400,
  },
  {
    id: 'optical-qa-laser',
    code: 'OPT-QA',
    nameEn: 'Optical QA Laser Module',
    nameVi: 'Mô-Đun Laser Quang Học QA',
    componentSpecEn: 'Keyence 405nm Telecentric Metrology Line Diode',
    componentSpecVi: 'Diode Laser Đo Quang Học Telecentric 405nm',
    operatingHours: 5_500,
    betaShape: 1.8,
    etaScaleHours: 16_000,
    mttrHours: 6.0,
    plannedPmHours: 1.5,
    unplannedDowntimeCostPerHrUsd: 1_500,
    plannedPmCostUsd: 1_650,
  },
] as const;

export const DEFAULT_ISO50001_BESS_INPUT: Iso50001BessInput = {
  factoryPeakLoadKw: 850,
  rooftopSolarKwp: 500,
  bessCapacityKwh: 800,
  roundTripEfficiencyPct: 92,
};

// Normalized 24-hour smart-factory load profile (1.00 peak during morning/evening shift overlap)
export const ISO50001_LOAD_PROFILE_24H: readonly number[] = [
  0.40, 0.38, 0.38, 0.39,
  0.46, 0.56, 0.68, 0.80,
  0.88, 0.92,
  1.00, 0.97,
  0.84, 0.88, 0.90, 0.91, 0.90,
  0.98, 0.95, 0.88,
  0.76, 0.64,
  0.46, 0.42,
];

// Normalized Southern Vietnam (HCMC / Binh Duong) rooftop solar PV bell curve (~4.71 PSH/day)
export const ISO50001_SOLAR_PROFILE_24H: readonly number[] = [
  0.00, 0.00, 0.00, 0.00, 0.00, 0.02,
  0.12, 0.31, 0.52, 0.72, 0.85, 0.92,
  0.90, 0.81, 0.67, 0.49, 0.28, 0.09,
  0.01, 0.00, 0.00, 0.00, 0.00, 0.00,
];

// ============================================================================
// PART 1 — WEIBULL ASSET SURVIVAL & OPTIMAL PM INTERVAL ANALYZER
// ============================================================================

const LANCZOS_COEFFS: readonly number[] = [
  0.99999999999980993,
  676.5203681218851,
  -1259.1392167224028,
  771.32342877765313,
  -176.61502916214059,
  12.507343278686905,
  -0.13857109526572012,
  9.9843695780195716e-6,
  1.5056327351493116e-7,
];

/**
 * High-precision Lanczos approximation of the Euler Gamma function Gamma(z) for real z > 0.
 * Relative accuracy < 1e-12 across z in [0.5, 100].
 */
export function gammaLanczos(z: number): number {
  if (z < 0.5) {
    return Math.PI / (Math.sin(Math.PI * z) * gammaLanczos(1 - z));
  }
  const shifted = z - 1;
  let x = LANCZOS_COEFFS[0];
  for (let i = 1; i < LANCZOS_COEFFS.length; i += 1) {
    x += LANCZOS_COEFFS[i] / (shifted + i);
  }
  const t = shifted + 7.5;
  return Math.sqrt(2 * Math.PI) * Math.pow(t, shifted + 0.5) * Math.exp(-t) * x;
}

/**
 * Exact 2-parameter Weibull survival probability R(t) = exp(-(t / eta)^beta).
 */
export function weibullReliability(tHours: number, etaHours: number, beta: number): number {
  if (tHours <= 0) return 1.0;
  if (etaHours <= 0 || beta <= 0) return 0.0;
  const ratio = tHours / etaHours;
  return Math.exp(-Math.pow(ratio, beta));
}

/**
 * Exact instantaneous Weibull hazard (failure) rate h(t) = (beta / eta) * (t / eta)^(beta - 1).
 */
export function weibullHazardRate(tHours: number, etaHours: number, beta: number): number {
  if (etaHours <= 0 || beta <= 0 || tHours < 0) return 0.0;
  if (tHours === 0) {
    if (Math.abs(beta - 1.0) < 1e-9) return 1.0 / etaHours;
    return beta > 1.0 ? 0.0 : Number.POSITIVE_INFINITY;
  }
  return (beta / etaHours) * Math.pow(tHours / etaHours, beta - 1.0);
}

/**
 * Exact Weibull Mean Time Between Failures: MTBF = eta * Gamma(1 + 1 / beta).
 */
export function weibullMtbfHours(etaHours: number, beta: number): number {
  if (etaHours <= 0 || beta <= 0) return 0.0;
  return etaHours * gammaLanczos(1.0 + 1.0 / beta);
}

/**
 * Exact conditional median Remaining Useful Life (RUL) given survival to age t0:
 * R(t0 + RUL) / R(t0) = 0.5  =>  RUL = eta * ((t0/eta)^beta + ln(2))^(1/beta) - t0.
 */
export function weibullConditionalMedianRul(
  operatingHours: number,
  etaHours: number,
  beta: number,
): number {
  const t0 = Math.max(0, operatingHours);
  if (etaHours <= 0 || beta <= 0) return 0;
  const scaled = Math.pow(t0 / etaHours, beta) + Math.LN2;
  return Math.max(0, etaHours * Math.pow(scaled, 1.0 / beta) - t0);
}

/**
 * Composite Simpson's Rule integration of truncated expected operating life E[min(T, X)] = Integral_0^T R(u) du.
 */
export function integrateWeibullSurvival(
  upperHours: number,
  etaHours: number,
  beta: number,
  intervals = 64,
): number {
  if (upperHours <= 0 || etaHours <= 0 || beta <= 0) return 0;
  const n = intervals % 2 === 0 ? intervals : intervals + 1;
  const h = upperHours / n;
  let sum = weibullReliability(0, etaHours, beta) + weibullReliability(upperHours, etaHours, beta);
  for (let i = 1; i < n; i += 1) {
    const u = i * h;
    sum += (i % 2 === 1 ? 4 : 2) * weibullReliability(u, etaHours, beta);
  }
  return (h / 3.0) * sum;
}

/**
 * Barlow-Hunter age-replacement expected maintenance cost per operating hour:
 * C(T) = [C_pm * R(T) + C_fail * (1 - R(T))] / Integral_0^T R(u) du.
 */
export function expectedAgeReplacementCostPerHr(
  intervalHours: number,
  etaHours: number,
  beta: number,
  plannedPmCostUsd: number,
  unplannedFailureCostUsd: number,
): number {
  if (intervalHours <= 0) return Number.POSITIVE_INFINITY;
  const r = weibullReliability(intervalHours, etaHours, beta);
  const expectedCycleCost = plannedPmCostUsd * r + unplannedFailureCostUsd * (1.0 - r);
  const expectedCycleLife = integrateWeibullSurvival(intervalHours, etaHours, beta, 64);
  if (expectedCycleLife <= 1e-9) return Number.POSITIVE_INFINITY;
  return expectedCycleCost / expectedCycleLife;
}

export function getWeibullAssetPreset(assetId: WeibullAssetId): WeibullAssetPreset {
  return (
    WEIBULL_ASSET_PRESETS.find((a) => a.id === assetId) ?? WEIBULL_ASSET_PRESETS[0]
  );
}

export function createWeibullInputFromPreset(assetId: WeibullAssetId): WeibullMaintenanceInput {
  const preset = getWeibullAssetPreset(assetId);
  return {
    assetId: preset.id,
    operatingHours: preset.operatingHours,
    betaShape: preset.betaShape,
    etaScaleHours: preset.etaScaleHours,
    mttrHours: preset.mttrHours,
    unplannedDowntimeCostPerHrUsd: preset.unplannedDowntimeCostPerHrUsd,
    plannedPmCostUsd: preset.plannedPmCostUsd,
    annualOperatingHours: DEFAULT_ANNUAL_OPERATING_HOURS,
    usdExchangeRateVnd: USD_EXCHANGE_RATE_VND,
  };
}

/**
 * Computes full Weibull asset survival analysis, hazard rate, conditional median RUL,
 * optimal preventive replacement interval t* (minimizing expected cost/hr), avoided
 * annual downtime savings (USD & VND), and dual SVG curve data.
 */
export function analyzeWeibullMaintenance(
  rawInput: WeibullMaintenanceInput,
): WeibullMaintenanceResult {
  const operatingHours = Math.max(0, Math.min(50_000, rawInput.operatingHours));
  const beta = Math.max(1.0, Math.min(4.0, rawInput.betaShape));
  const eta = Math.max(500, Math.min(50_000, rawInput.etaScaleHours));
  const mttrHours = Math.max(0.5, Math.min(72, rawInput.mttrHours));
  const downtimeCostPerHr = Math.max(100, Math.min(25_000, rawInput.unplannedDowntimeCostPerHrUsd));
  const plannedPmCostUsd = Math.max(100, Math.min(50_000, rawInput.plannedPmCostUsd));
  const annualOpsHours = rawInput.annualOperatingHours ?? DEFAULT_ANNUAL_OPERATING_HOURS;
  const fxVnd = rawInput.usdExchangeRateVnd ?? USD_EXCHANGE_RATE_VND;

  // Total unplanned failure cost = lost production during MTTR + expedited breakdown parts/rebuild (1.65x PM)
  const unplannedFailureCostUsd = Math.round(downtimeCostPerHr * mttrHours + plannedPmCostUsd * 1.65);

  const rNow = weibullReliability(operatingHours, eta, beta);
  const hNow = weibullHazardRate(operatingHours, eta, beta);
  const mtbfHours = weibullMtbfHours(eta, beta);
  const medianRulHours = weibullConditionalMedianRul(operatingHours, eta, beta);
  const reactiveCostPerHrUsd = unplannedFailureCostUsd / mtbfHours;

  // Search for optimal preventive age-replacement interval t* minimizing C(T)
  let pmOptimizationBeneficial = false;
  let optimalPmIntervalHours = mtbfHours;
  let optimalCostPerHrUsd = reactiveCostPerHrUsd;

  if (beta > 1.005 && unplannedFailureCostUsd > plannedPmCostUsd) {
    const gridSteps = 200;
    const tMin = eta * 0.02;
    const tMax = eta * 4.5;
    const logMin = Math.log(tMin);
    const logMax = Math.log(tMax);

    let bestIdx = 0;
    let bestCost = Number.POSITIVE_INFINITY;
    const gridT: number[] = new Array(gridSteps + 1);

    for (let i = 0; i <= gridSteps; i += 1) {
      const t = Math.exp(logMin + (i / gridSteps) * (logMax - logMin));
      gridT[i] = t;
      const cost = expectedAgeReplacementCostPerHr(
        t,
        eta,
        beta,
        plannedPmCostUsd,
        unplannedFailureCostUsd,
      );
      if (cost < bestCost) {
        bestCost = cost;
        bestIdx = i;
      }
    }

    // Golden-section search refinement around the global minimum bracket
    let lo = gridT[Math.max(0, bestIdx - 1)];
    let hi = gridT[Math.min(gridSteps, bestIdx + 1)];
    const invPhi = (Math.sqrt(5) - 1) / 2;

    let c = hi - invPhi * (hi - lo);
    let d = lo + invPhi * (hi - lo);
    let fc = expectedAgeReplacementCostPerHr(c, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);
    let fd = expectedAgeReplacementCostPerHr(d, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);

    for (let iter = 0; iter < 42; iter += 1) {
      if (fc < fd) {
        hi = d;
        d = c;
        fd = fc;
        c = hi - invPhi * (hi - lo);
        fc = expectedAgeReplacementCostPerHr(c, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);
      } else {
        lo = c;
        c = d;
        fc = fd;
        d = lo + invPhi * (hi - lo);
        fd = expectedAgeReplacementCostPerHr(d, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);
      }
    }

    const refinedT = (lo + hi) / 2;
    const refinedCost = expectedAgeReplacementCostPerHr(
      refinedT,
      eta,
      beta,
      plannedPmCostUsd,
      unplannedFailureCostUsd,
    );

    if (refinedCost < reactiveCostPerHrUsd - 1e-6) {
      pmOptimizationBeneficial = true;
      optimalPmIntervalHours = refinedT;
      optimalCostPerHrUsd = refinedCost;
    }
  }

  const currentAgeCostPerHrUsd =
    operatingHours > 0
      ? expectedAgeReplacementCostPerHr(
          operatingHours,
          eta,
          beta,
          plannedPmCostUsd,
          unplannedFailureCostUsd,
        )
      : reactiveCostPerHrUsd;

  const hourlySavingsUsd = Math.max(0, reactiveCostPerHrUsd - optimalCostPerHrUsd);
  const annualAvoidedDowntimeSavingsUsd = Math.round(hourlySavingsUsd * annualOpsHours);
  const annualAvoidedDowntimeSavingsVnd = Math.round(annualAvoidedDowntimeSavingsUsd * fxVnd);

  // Expected unplanned downtime hours/yr avoided by preventive replacement at t*
  let avoidedDowntimeHoursPerYear = 0;
  if (pmOptimizationBeneficial) {
    const reactiveDowntimeHrsYr = (annualOpsHours / mtbfHours) * mttrHours;
    const optCycleLife = integrateWeibullSurvival(optimalPmIntervalHours, eta, beta, 64);
    const failProbAtOpt = 1.0 - weibullReliability(optimalPmIntervalHours, eta, beta);
    const optUnplannedDowntimeHrsYr =
      optCycleLife > 0 ? (annualOpsHours / optCycleLife) * failProbAtOpt * mttrHours : reactiveDowntimeHrsYr;
    avoidedDowntimeHoursPerYear = Math.max(0, reactiveDowntimeHrsYr - optUnplannedDowntimeHrsYr);
  }

  const hoursUntilOptimalPm = optimalPmIntervalHours - operatingHours;
  let pmActionStatus: WeibullPmActionStatus = 'NOMINAL';
  if (operatingHours >= optimalPmIntervalHours) {
    pmActionStatus = 'OVERDUE_PM';
  } else if (operatingHours >= optimalPmIntervalHours * 0.85) {
    pmActionStatus = 'SCHEDULE_WINDOW';
  }

  // Generate 60-point Dual Curve spanning [0, chartMaxHours]
  const chartMaxHours = Math.max(
    eta * 1.45,
    operatingHours * 1.25,
    pmOptimizationBeneficial ? optimalPmIntervalHours * 1.65 : eta * 1.45,
  );
  const curveSteps = 60;
  const curve: WeibullDualCurvePoint[] = [];
  const costDisplayCap = reactiveCostPerHrUsd * 3.5;

  for (let i = 0; i <= curveSteps; i += 1) {
    const t = (i / curveSteps) * chartMaxHours;
    const survPct = weibullReliability(t, eta, beta) * 100;
    const haz1000 = weibullHazardRate(t, eta, beta) * 1000;
    const rawCost =
      t < chartMaxHours * 0.03
        ? costDisplayCap
        : expectedAgeReplacementCostPerHr(t, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);

    curve.push({
      hours: Math.round(t),
      survivalPct: Math.round(survPct * 100) / 100,
      hazardRatePer1000Hrs: Math.round(haz1000 * 10000) / 10000,
      expectedCostPerHrUsd: Math.round(Math.min(costDisplayCap, rawCost) * 1000) / 1000,
    });
  }

  return {
    assetId: rawInput.assetId,
    operatingHours: Math.round(operatingHours),
    betaShape: Math.round(beta * 100) / 100,
    etaScaleHours: Math.round(eta),
    mttrHours: Math.round(mttrHours * 10) / 10,
    unplannedFailureCostUsd,
    plannedPmCostUsd: Math.round(plannedPmCostUsd),
    reliabilityPct: Math.round(rNow * 10000) / 100,
    cumulativeFailurePct: Math.round((1.0 - rNow) * 10000) / 100,
    hazardRatePerHr: Number(hNow.toFixed(8)),
    hazardRatePer1000Hrs: Math.round(hNow * 1000 * 1000) / 1000,
    mtbfHours: Math.round(mtbfHours),
    medianRulHours: Math.round(medianRulHours),
    optimalPmIntervalHours: Math.round(optimalPmIntervalHours),
    hoursUntilOptimalPm: Math.round(hoursUntilOptimalPm),
    optimalCostPerHrUsd: Math.round(optimalCostPerHrUsd * 1000) / 1000,
    reactiveCostPerHrUsd: Math.round(reactiveCostPerHrUsd * 1000) / 1000,
    currentAgeCostPerHrUsd: Math.round(currentAgeCostPerHrUsd * 1000) / 1000,
    pmOptimizationBeneficial,
    pmActionStatus,
    avoidedDowntimeHoursPerYear: Math.round(avoidedDowntimeHoursPerYear * 10) / 10,
    annualAvoidedDowntimeSavingsUsd,
    annualAvoidedDowntimeSavingsVnd,
    curve,
  };
}

// ============================================================================
// PART 2 — ISO 50001 24-HOUR EVN 3-TIER TARIFF & BESS PEAK-SHAVING OPTIMIZER
// ============================================================================

/**
 * Classifies each hour (0..23) into official Vietnam EVN industrial 3-tier tariff schedule:
 * - Off-Peak:    22:00 - 04:00 (hours 22, 23, 0, 1, 2, 3) -> 1,146 VND/kWh
 * - Super-Peak:  09:30 - 11:30 & 17:00 - 20:00 (hours 10, 11, 17, 18, 19) -> 3,171 VND/kWh
 * - Normal:      remaining 13 hours -> 1,738 VND/kWh
 */
export function getIso50001TariffTier(hour: number): Iso50001TariffTier {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 22 || h < 4) return 'off-peak';
  if ((h >= 10 && h < 12) || (h >= 17 && h < 20)) return 'super-peak';
  return 'normal';
}

export function getIso50001TariffRateVnd(tier: Iso50001TariffTier): number {
  if (tier === 'off-peak') return ISO50001_EVN_TARIFF_VND_KWH.offPeak;
  if (tier === 'super-peak') return ISO50001_EVN_TARIFF_VND_KWH.superPeak;
  return ISO50001_EVN_TARIFF_VND_KWH.normal;
}

interface InternalDispatchRun {
  hourly: Iso50001HourlyPoint[];
  dailyLoadKwh: number;
  dailySolarGenKwh: number;
  dailySolarConsumedKwh: number;
  dailySolarCurtailedKwh: number;
  dailyGridImportKwh: number;
  dailyBessChargedKwh: number;
  dailyBessDischargedKwh: number;
  dailyBessLossesKwh: number;
  startStoredKwh: number;
  endStoredKwh: number;
  minSocPct: number;
  maxSocPct: number;
  dailyBaselineCostVnd: number;
  dailyOptimizedCostVnd: number;
  baselinePeakKw: number;
  optimizedPeakKw: number;
  superPeakBaselineMaxKw: number;
  superPeakOptimizedMaxKw: number;
  superPeakBaselineKwh: number;
  superPeakOptimizedKwh: number;
  solarStoredInBessKwh: number;
}

function executeSingleDayDispatch(
  factoryPeakLoadKw: number,
  rooftopSolarKwp: number,
  bessKwh: number,
  rteFraction: number,
  initialStoredKwh: number,
): InternalDispatchRun {
  const minStoredKwh = bessKwh * (ISO50001_MIN_SOC_PCT / 100.0);
  const maxStoredKwh = bessKwh * (ISO50001_MAX_SOC_PCT / 100.0);
  const usableSpanKwh = Math.max(0, maxStoredKwh - minStoredKwh);
  const maxPowerKw = bessKwh * 0.5; // 0.5C industrial LFP inverter rating
  const etaOneWay = Math.sqrt(rteFraction);

  // Pre-compute solar surplus & morning peak deficit for solar-aware ISO 50001 dispatch
  let expectedMiddaySolarSurplusKwh = 0;
  let expectedTotalSolarSurplusKwh = 0;
  let expectedMorningPeakDeficitKwh = 0;
  for (let h = 6; h <= 17; h += 1) {
    const loadH = factoryPeakLoadKw * ISO50001_LOAD_PROFILE_24H[h];
    const solarH = rooftopSolarKwp * ISO50001_SOLAR_PROFILE_24H[h];
    if (solarH > loadH) {
      expectedTotalSolarSurplusKwh += solarH - loadH;
      if (h >= 12 && h <= 16) {
        expectedMiddaySolarSurplusKwh += solarH - loadH;
      }
    } else if (h === 10 || h === 11) {
      expectedMorningPeakDeficitKwh += loadH - solarH;
    }
  }
  const eveningReserveAboveMinKwh = Math.max(
    0,
    usableSpanKwh * 0.58 - expectedMiddaySolarSurplusKwh * etaOneWay,
  );
  // Leave overnight headroom for free daytime solar surplus instead of over-charging from paid off-peak grid
  const roomToLeaveForSolarKwh = Math.min(usableSpanKwh, expectedTotalSolarSurplusKwh * etaOneWay);
  const morningDrawStoredKwh = Math.min(usableSpanKwh, expectedMorningPeakDeficitKwh / etaOneWay);
  const offPeakTargetStoredKwh = Math.min(
    maxStoredKwh,
    Math.max(minStoredKwh, maxStoredKwh - roomToLeaveForSolarKwh + morningDrawStoredKwh),
  );

  let storedKwh = bessKwh > 0 ? Math.max(minStoredKwh, Math.min(maxStoredKwh, initialStoredKwh)) : 0;
  const startStoredKwh = storedKwh;

  const hourly: Iso50001HourlyPoint[] = [];
  let dailyLoadKwh = 0;
  let dailySolarGenKwh = 0;
  let dailySolarConsumedKwh = 0;
  let dailySolarCurtailedKwh = 0;
  let dailyGridImportKwh = 0;
  let dailyBessChargedKwh = 0;
  let dailyBessDischargedKwh = 0;
  let dailyBessLossesKwh = 0;
  let dailyBaselineCostVnd = 0;
  let dailyOptimizedCostVnd = 0;
  let baselinePeakKw = 0;
  let optimizedPeakKw = 0;
  let superPeakBaselineMaxKw = 0;
  let superPeakOptimizedMaxKw = 0;
  let superPeakBaselineKwh = 0;
  let superPeakOptimizedKwh = 0;
  let solarStoredInBessKwh = 0;

  let minSocPct = bessKwh > 0 ? (storedKwh / bessKwh) * 100.0 : 0;
  let maxSocPct = bessKwh > 0 ? (storedKwh / bessKwh) * 100.0 : 0;

  for (let hour = 0; hour < 24; hour += 1) {
    const tier = getIso50001TariffTier(hour);
    const rateVnd = getIso50001TariffRateVnd(tier);
    const loadKw = factoryPeakLoadKw * ISO50001_LOAD_PROFILE_24H[hour];
    const solarKw = rooftopSolarKwp * ISO50001_SOLAR_PROFILE_24H[hour];
    const netAfterSolar = loadKw - solarKw;

    const socStartPct = bessKwh > 0 ? (storedKwh / bessKwh) * 100.0 : 0;
    let bessChargeKw = 0;
    let bessDischargeKw = 0;
    let bessLossKw = 0;
    let solarCurtailKw = 0;
    let netGridImportKw = 0;

    if (netAfterSolar < 0) {
      // Midday / excess rooftop solar surplus -> charge BESS first, curtail remaining
      const surplusKw = -netAfterSolar;
      if (bessKwh > 0) {
        const maxRoomAcKw = Math.max(0, (maxStoredKwh - storedKwh) / etaOneWay);
        bessChargeKw = Math.min(surplusKw, maxPowerKw, maxRoomAcKw);
        const storedDelta = bessChargeKw * etaOneWay;
        storedKwh = Math.min(maxStoredKwh, storedKwh + storedDelta);
        bessLossKw = Math.max(0, bessChargeKw - storedDelta);
        solarStoredInBessKwh += bessChargeKw;
      }
      solarCurtailKw = Math.max(0, surplusKw - bessChargeKw);
      netGridImportKw = 0;
    } else if (tier === 'super-peak') {
      // EVN Super-Peak (09:30-11:30 & 17:00-20:00, 3,171 VND/kWh) -> paced BESS peak-shaving discharge
      if (bessKwh > 0) {
        const isMorningPeak = hour < 12;
        const floorKwh = isMorningPeak ? minStoredKwh + eveningReserveAboveMinKwh : minStoredKwh;
        const remainingWindowHrs = isMorningPeak ? 12 - hour : 20 - hour;
        const maxAvailableAcKwh = Math.max(0, (storedKwh - floorKwh) * etaOneWay);
        const pacedDischargeKw = maxAvailableAcKwh / Math.max(1, remainingWindowHrs);
        bessDischargeKw = Math.min(netAfterSolar, maxPowerKw, maxAvailableAcKwh, pacedDischargeKw);
        const storedDrop = bessDischargeKw / etaOneWay;
        storedKwh = Math.max(minStoredKwh, storedKwh - storedDrop);
        bessLossKw = Math.max(0, storedDrop - bessDischargeKw);
      }
      netGridImportKw = Math.max(0, netAfterSolar - bessDischargeKw);
    } else if (tier === 'off-peak') {
      // EVN Off-Peak (22:00-04:00, 1,146 VND/kWh) -> solar-aware pre-charge without causing peak spike
      if (bessKwh > 0 && storedKwh < offPeakTargetStoredKwh) {
        const remainingOffPeakHrs = hour >= 22 ? 24 - hour + 4 : 4 - hour;
        const maxRoomAcKw = Math.max(0, (offPeakTargetStoredKwh - storedKwh) / etaOneWay);
        const pacedChargeKw = (maxRoomAcKw / Math.max(1, remainingOffPeakHrs)) * 1.15;
        const gridHeadroomKw = Math.max(0, factoryPeakLoadKw * 0.85 - netAfterSolar);
        bessChargeKw = Math.min(maxPowerKw, maxRoomAcKw, pacedChargeKw, gridHeadroomKw);
        const storedDelta = bessChargeKw * etaOneWay;
        storedKwh = Math.min(maxStoredKwh, storedKwh + storedDelta);
        bessLossKw = Math.max(0, bessChargeKw - storedDelta);
      }
      netGridImportKw = netAfterSolar + bessChargeKw;
    } else {
      // EVN Normal hours (1,738 VND/kWh): hold BESS charge steady
      netGridImportKw = netAfterSolar;
    }

    const socEndPct = bessKwh > 0 ? (storedKwh / bessKwh) * 100.0 : 0;
    if (bessKwh > 0) {
      minSocPct = Math.min(minSocPct, socStartPct, socEndPct);
      maxSocPct = Math.max(maxSocPct, socStartPct, socEndPct);
    }

    const solarSelfConsumedKw = Math.max(0, solarKw - solarCurtailKw);
    const baselineCostVnd = loadKw * rateVnd;
    const optimizedCostVnd = netGridImportKw * rateVnd;

    dailyLoadKwh += loadKw;
    dailySolarGenKwh += solarKw;
    dailySolarConsumedKwh += solarSelfConsumedKw;
    dailySolarCurtailedKwh += solarCurtailKw;
    dailyGridImportKwh += netGridImportKw;
    dailyBessChargedKwh += bessChargeKw;
    dailyBessDischargedKwh += bessDischargeKw;
    dailyBessLossesKwh += bessLossKw;
    dailyBaselineCostVnd += baselineCostVnd;
    dailyOptimizedCostVnd += optimizedCostVnd;

    baselinePeakKw = Math.max(baselinePeakKw, loadKw);
    optimizedPeakKw = Math.max(optimizedPeakKw, netGridImportKw);

    if (tier === 'super-peak') {
      superPeakBaselineMaxKw = Math.max(superPeakBaselineMaxKw, loadKw);
      superPeakOptimizedMaxKw = Math.max(superPeakOptimizedMaxKw, netGridImportKw);
      superPeakBaselineKwh += loadKw;
      superPeakOptimizedKwh += netGridImportKw;
    }

    hourly.push({
      hour,
      tariffTier: tier,
      tariffVndPerKwh: rateVnd,
      factoryLoadKw: Math.round(loadKw * 100) / 100,
      solarGenKw: Math.round(solarKw * 100) / 100,
      solarSelfConsumedKw: Math.round(solarSelfConsumedKw * 100) / 100,
      solarCurtailedKw: Math.round(solarCurtailKw * 100) / 100,
      bessChargeKw: Math.round(bessChargeKw * 100) / 100,
      bessDischargeKw: Math.round(bessDischargeKw * 100) / 100,
      bessLossKw: Math.round(bessLossKw * 100) / 100,
      netGridImportKw: Math.round(netGridImportKw * 100) / 100,
      socStartPct: Math.round(socStartPct * 100) / 100,
      socEndPct: Math.round(socEndPct * 100) / 100,
      baselineCostVnd: Math.round(baselineCostVnd),
      optimizedCostVnd: Math.round(optimizedCostVnd),
    });
  }

  return {
    hourly,
    dailyLoadKwh,
    dailySolarGenKwh,
    dailySolarConsumedKwh,
    dailySolarCurtailedKwh,
    dailyGridImportKwh,
    dailyBessChargedKwh,
    dailyBessDischargedKwh,
    dailyBessLossesKwh,
    startStoredKwh,
    endStoredKwh: storedKwh,
    minSocPct,
    maxSocPct,
    dailyBaselineCostVnd,
    dailyOptimizedCostVnd,
    baselinePeakKw,
    optimizedPeakKw,
    superPeakBaselineMaxKw,
    superPeakOptimizedMaxKw,
    superPeakBaselineKwh,
    superPeakOptimizedKwh,
    solarStoredInBessKwh,
  };
}

/**
 * Deterministic ISO 50001 24-hour EVN 3-tier industrial tariff & BESS Peak-Shaving Optimizer.
 * Uses a 2-cycle steady-state warm-up so midnight SoC is cyclic, guaranteeing strict
 * 24h energy conservation and SoC bounds [10%..100%] for any active BESS.
 */
export function optimizeIso50001Bess(rawInput: Iso50001BessInput): Iso50001BessResult {
  const factoryPeakLoadKw = Math.max(200, Math.min(2_000, rawInput.factoryPeakLoadKw));
  const rooftopSolarKwp = Math.max(0, Math.min(1_000, rawInput.rooftopSolarKwp));
  const bessCapacityKwh = Math.max(0, Math.min(2_000, rawInput.bessCapacityKwh));
  const roundTripEfficiencyPct = Math.max(85, Math.min(95, rawInput.roundTripEfficiencyPct));
  const rteFraction = roundTripEfficiencyPct / 100.0;

  // Cycle 1: warm-up day to establish cyclic midnight SoC steady-state
  const warmupInitialStoredKwh = bessCapacityKwh * 0.55;
  const warmup = executeSingleDayDispatch(
    factoryPeakLoadKw,
    rooftopSolarKwp,
    bessCapacityKwh,
    rteFraction,
    warmupInitialStoredKwh,
  );

  // Cycle 2: steady-state production day recorded for ISO 50001 audit
  const run = executeSingleDayDispatch(
    factoryPeakLoadKw,
    rooftopSolarKwp,
    bessCapacityKwh,
    rteFraction,
    warmup.endStoredKwh,
  );

  // Reference solar-only run (bess = 0) to isolate marginal BESS CapEx payback
  const solarOnlyRun =
    bessCapacityKwh > 0
      ? executeSingleDayDispatch(factoryPeakLoadKw, rooftopSolarKwp, 0, rteFraction, 0)
      : run;

  const deltaStoredEnergyKwh = run.endStoredKwh - run.startStoredKwh;
  const totalInKwh = run.dailyGridImportKwh + run.dailySolarGenKwh;
  const totalOutKwh =
    run.dailyLoadKwh + run.dailySolarCurtailedKwh + run.dailyBessLossesKwh + deltaStoredEnergyKwh;
  const energyBalanceResidualKwh = Math.abs(totalInKwh - totalOutKwh);

  const monthlyBaselineCostVnd = Math.round(run.dailyBaselineCostVnd * ISO50001_WORKING_DAYS_PER_MONTH);
  const monthlyOptimizedCostVnd = Math.round(run.dailyOptimizedCostVnd * ISO50001_WORKING_DAYS_PER_MONTH);
  const monthlySavingsVnd = Math.max(0, monthlyBaselineCostVnd - monthlyOptimizedCostVnd);
  const monthlySavingsPct =
    monthlyBaselineCostVnd > 0
      ? Math.round((monthlySavingsVnd / monthlyBaselineCostVnd) * 1000) / 10
      : 0;
  const annualSavingsVnd = monthlySavingsVnd * 12;
  const annualSavingsUsd = Math.round(annualSavingsVnd / USD_EXCHANGE_RATE_VND);

  const peakDemandShavingKw = Math.max(0, run.baselinePeakKw - run.optimizedPeakKw);
  const superPeakShavingKw = Math.max(0, run.superPeakBaselineMaxKw - run.superPeakOptimizedMaxKw);
  const superPeakEnergyShavedPct =
    run.superPeakBaselineKwh > 0
      ? Math.round(
          ((run.superPeakBaselineKwh - run.superPeakOptimizedKwh) / run.superPeakBaselineKwh) * 1000,
        ) / 10
      : 0;

  // Annual Scope-2 CO2e avoided: Solar self-consumed (0.6766 kg/kWh) + grid-charged BESS peak displacement (0.14 kg/kWh)
  const gridShiftedDischargeKwh = Math.max(
    0,
    run.dailyBessDischargedKwh - run.solarStoredInBessKwh * rteFraction,
  );
  const dailyCo2AvoidedKg =
    run.dailySolarConsumedKwh * ISO50001_GRID_CO2_KG_PER_KWH +
    gridShiftedDischargeKwh * ISO50001_PEAKER_CO2_DELTA_KG_PER_KWH;
  const annualScope2Co2AvoidedTonnes =
    Math.round(((dailyCo2AvoidedKg * ISO50001_WORKING_DAYS_PER_YEAR) / 1000.0) * 10) / 10;

  const solarCapexVnd = Math.round(rooftopSolarKwp * ISO50001_SOLAR_CAPEX_VND_PER_KWP);
  const bessCapexVnd = Math.round(bessCapacityKwh * ISO50001_BESS_CAPEX_VND_PER_KWH);
  const totalCapexVnd = solarCapexVnd + bessCapexVnd;

  const solarOnlyMonthlyVnd = Math.round(
    solarOnlyRun.dailyOptimizedCostVnd * ISO50001_WORKING_DAYS_PER_MONTH,
  );
  const bessMarginalAnnualSavingsVnd = Math.max(
    0,
    (solarOnlyMonthlyVnd - monthlyOptimizedCostVnd) * 12,
  );
  const bessCapexPaybackYears =
    bessCapexVnd > 0 && bessMarginalAnnualSavingsVnd > 0
      ? Math.round((bessCapexVnd / bessMarginalAnnualSavingsVnd) * 10) / 10
      : 0;
  const totalMicrogridPaybackYears =
    totalCapexVnd > 0 && annualSavingsVnd > 0
      ? Math.round((totalCapexVnd / annualSavingsVnd) * 10) / 10
      : 0;

  return {
    factoryPeakLoadKw: Math.round(factoryPeakLoadKw * 10) / 10,
    rooftopSolarKwp: Math.round(rooftopSolarKwp * 10) / 10,
    bessCapacityKwh: Math.round(bessCapacityKwh * 10) / 10,
    roundTripEfficiencyPct: Math.round(roundTripEfficiencyPct * 10) / 10,
    hourly: run.hourly,
    dailyLoadKwh: Math.round(run.dailyLoadKwh * 10) / 10,
    dailySolarGenKwh: Math.round(run.dailySolarGenKwh * 10) / 10,
    dailySolarConsumedKwh: Math.round(run.dailySolarConsumedKwh * 10) / 10,
    dailySolarCurtailedKwh: Math.round(run.dailySolarCurtailedKwh * 10) / 10,
    dailyGridImportKwh: Math.round(run.dailyGridImportKwh * 10) / 10,
    dailyBessChargedKwh: Math.round(run.dailyBessChargedKwh * 10) / 10,
    dailyBessDischargedKwh: Math.round(run.dailyBessDischargedKwh * 10) / 10,
    dailyBessLossesKwh: Math.round(run.dailyBessLossesKwh * 10) / 10,
    deltaStoredEnergyKwh: Math.round(deltaStoredEnergyKwh * 100) / 100,
    energyBalanceResidualKwh: Math.round(energyBalanceResidualKwh * 10000) / 10000,
    minSocPct: Math.round(run.minSocPct * 10) / 10,
    maxSocPct: Math.round(run.maxSocPct * 10) / 10,
    baselinePeakDemandKw: Math.round(run.baselinePeakKw * 10) / 10,
    optimizedPeakDemandKw: Math.round(run.optimizedPeakKw * 10) / 10,
    peakDemandShavingKw: Math.round(peakDemandShavingKw * 10) / 10,
    superPeakBaselineKw: Math.round(run.superPeakBaselineMaxKw * 10) / 10,
    superPeakOptimizedKw: Math.round(run.superPeakOptimizedMaxKw * 10) / 10,
    superPeakShavingKw: Math.round(superPeakShavingKw * 10) / 10,
    superPeakEnergyShavedPct,
    monthlyBaselineCostVnd,
    monthlyOptimizedCostVnd,
    monthlySavingsVnd,
    monthlySavingsPct,
    annualSavingsVnd,
    annualSavingsUsd,
    annualScope2Co2AvoidedTonnes,
    solarCapexVnd,
    bessCapexVnd,
    totalCapexVnd,
    bessCapexPaybackYears,
    totalMicrogridPaybackYears,
  };
}
