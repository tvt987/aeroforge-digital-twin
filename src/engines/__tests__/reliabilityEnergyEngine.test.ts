import { describe, expect, it } from 'vitest';
import {
  analyzeWeibullMaintenance,
  createWeibullInputFromPreset,
  DEFAULT_ISO50001_BESS_INPUT,
  expectedAgeReplacementCostPerHr,
  gammaLanczos,
  getIso50001TariffRateVnd,
  getIso50001TariffTier,
  integrateWeibullSurvival,
  ISO50001_EVN_TARIFF_VND_KWH,
  ISO50001_MAX_SOC_PCT,
  ISO50001_MIN_SOC_PCT,
  optimizeIso50001Bess,
  USD_EXCHANGE_RATE_VND,
  WEIBULL_ASSET_PRESETS,
  weibullConditionalMedianRul,
  weibullHazardRate,
  weibullMtbfHours,
  weibullReliability,
} from '../reliabilityEnergyEngine';
import type { Iso50001BessInput, WeibullAssetId } from '../../types/factory';

describe('reliabilityEnergyEngine — Part 1: Weibull Asset Survival & Optimal PM Analyzer', () => {
  it('computes Euler Gamma via Lanczos approximation to high precision', () => {
    expect(gammaLanczos(1)).toBeCloseTo(1.0, 10);
    expect(gammaLanczos(2)).toBeCloseTo(1.0, 10);
    expect(gammaLanczos(1.5)).toBeCloseTo(Math.sqrt(Math.PI) / 2, 10);
    expect(gammaLanczos(0.5)).toBeCloseTo(Math.sqrt(Math.PI), 10);
  });

  it('satisfies exact Weibull reliability identities R(0)=1 and R(eta)=e^-1', () => {
    for (const beta of [1.0, 1.8, 2.6, 3.5, 4.0]) {
      expect(weibullReliability(0, 9000, beta)).toBe(1.0);
      expect(weibullReliability(9000, 9000, beta)).toBeCloseTo(Math.exp(-1), 10);
    }
  });

  it('guarantees strict monotonic decrease of Weibull survival R(t) with operating hours', () => {
    const times = [0, 500, 1500, 3000, 6000, 9000, 12000, 18000];
    for (let i = 1; i < times.length; i += 1) {
      const prev = weibullReliability(times[i - 1], 9000, 2.6);
      const curr = weibullReliability(times[i], 9000, 2.6);
      expect(curr).toBeLessThan(prev);
      expect(curr).toBeGreaterThanOrEqual(0);
    }
  });

  it('produces constant hazard rate for beta=1 and strictly increasing hazard rate for wear-out beta>1', () => {
    const h1Early = weibullHazardRate(1000, 10000, 1.0);
    const h1Late = weibullHazardRate(8000, 10000, 1.0);
    expect(h1Early).toBeCloseTo(0.0001, 10);
    expect(h1Late).toBeCloseTo(h1Early, 10);

    const wearTimes = [500, 2000, 4500, 8000, 12000];
    for (let i = 1; i < wearTimes.length; i += 1) {
      expect(weibullHazardRate(wearTimes[i], 9000, 2.6)).toBeGreaterThan(
        weibullHazardRate(wearTimes[i - 1], 9000, 2.6),
      );
    }
  });

  it('computes exact Weibull MTBF = eta * Gamma(1 + 1/beta)', () => {
    expect(weibullMtbfHours(10000, 1.0)).toBeCloseTo(10000, 6);
    expect(weibullMtbfHours(10000, 2.0)).toBeCloseTo(10000 * (Math.sqrt(Math.PI) / 2), 4);
    expect(weibullMtbfHours(9000, 2.6)).toBeGreaterThan(7800);
    expect(weibullMtbfHours(9000, 2.6)).toBeLessThan(8200);
  });

  it('computes exact conditional median RUL such that R(t0 + RUL) / R(t0) = 0.5', () => {
    const eta = 9000;
    const beta = 2.6;
    for (const t0 of [0, 1500, 3200, 7500, 11000]) {
      const rul = weibullConditionalMedianRul(t0, eta, beta);
      const conditionalSurvival =
        weibullReliability(t0 + rul, eta, beta) / weibullReliability(t0, eta, beta);
      expect(conditionalSurvival).toBeCloseTo(0.5, 9);
    }
  });

  it('shows memoryless constant RUL for beta=1 and strictly decreasing RUL with age for beta>1', () => {
    const rulExp0 = weibullConditionalMedianRul(0, 10000, 1.0);
    const rulExp5k = weibullConditionalMedianRul(5000, 10000, 1.0);
    expect(rulExp5k).toBeCloseTo(rulExp0, 8);

    const rulWear0 = weibullConditionalMedianRul(0, 9000, 2.6);
    const rulWear3k = weibullConditionalMedianRul(3000, 9000, 2.6);
    const rulWear7k = weibullConditionalMedianRul(7000, 9000, 2.6);
    expect(rulWear3k).toBeLessThan(rulWear0);
    expect(rulWear7k).toBeLessThan(rulWear3k);
    expect(rulWear7k).toBeGreaterThan(0);
  });

  it('integrates truncated survival life accurately converging to MTBF at large T', () => {
    const eta = 8000;
    const beta = 2.5;
    const integralLarge = integrateWeibullSurvival(eta * 4.0, eta, beta, 128);
    expect(integralLarge).toBeCloseTo(weibullMtbfHours(eta, beta), 1);
  });

  it('finds exact optimal PM interval t* that strictly minimizes expected cost per operating hour', () => {
    const input = createWeibullInputFromPreset('cnc-spindle-bearing');
    const result = analyzeWeibullMaintenance(input);

    expect(result.pmOptimizationBeneficial).toBe(true);
    expect(result.optimalCostPerHrUsd).toBeLessThan(result.reactiveCostPerHrUsd);
    expect(result.optimalPmIntervalHours).toBeGreaterThan(500);
    expect(result.optimalPmIntervalHours).toBeLessThan(result.etaScaleHours);

    const cOpt = expectedAgeReplacementCostPerHr(
      result.optimalPmIntervalHours,
      input.etaScaleHours,
      input.betaShape,
      input.plannedPmCostUsd,
      result.unplannedFailureCostUsd,
    );

    for (const mult of [0.5, 0.75, 0.88, 1.15, 1.4, 2.0]) {
      const cOther = expectedAgeReplacementCostPerHr(
        result.optimalPmIntervalHours * mult,
        input.etaScaleHours,
        input.betaShape,
        input.plannedPmCostUsd,
        result.unplannedFailureCostUsd,
      );
      expect(cOther).toBeGreaterThanOrEqual(cOpt - 1e-4);
    }
  });

  it('shifts optimal PM interval t* earlier when unplanned downtime cost increases', () => {
    const base = createWeibullInputFromPreset('cnc-spindle-bearing');
    const lowCost = analyzeWeibullMaintenance({ ...base, unplannedDowntimeCostPerHrUsd: 800 });
    const highCost = analyzeWeibullMaintenance({ ...base, unplannedDowntimeCostPerHrUsd: 4000 });

    expect(highCost.optimalPmIntervalHours).toBeLessThan(lowCost.optimalPmIntervalHours);
    expect(highCost.annualAvoidedDowntimeSavingsUsd).toBeGreaterThan(
      lowCost.annualAvoidedDowntimeSavingsUsd,
    );
  });

  it('shifts optimal PM interval t* later when planned PM cost increases', () => {
    const base = createWeibullInputFromPreset('hydraulic-servo-press');
    const cheapPm = analyzeWeibullMaintenance({ ...base, plannedPmCostUsd: 1000 });
    const expensivePm = analyzeWeibullMaintenance({ ...base, plannedPmCostUsd: 5000 });

    expect(expensivePm.optimalPmIntervalHours).toBeGreaterThan(cheapPm.optimalPmIntervalHours);
  });

  it('identifies run-to-failure as non-improvable under exponential beta=1.0 hazard', () => {
    const base = createWeibullInputFromPreset('cnc-spindle-bearing');
    const expRes = analyzeWeibullMaintenance({ ...base, betaShape: 1.0 });

    expect(expRes.pmOptimizationBeneficial).toBe(false);
    expect(expRes.annualAvoidedDowntimeSavingsUsd).toBe(0);
    expect(expRes.annualAvoidedDowntimeSavingsVnd).toBe(0);
    expect(expRes.optimalCostPerHrUsd).toBeCloseTo(expRes.reactiveCostPerHrUsd, 3);
  });

  it('classifies PM action status accurately across NOMINAL, SCHEDULE_WINDOW, and OVERDUE_PM', () => {
    const base = createWeibullInputFromPreset('cnc-spindle-bearing');
    const ref = analyzeWeibullMaintenance(base);
    const tStar = ref.optimalPmIntervalHours;

    const nominal = analyzeWeibullMaintenance({ ...base, operatingHours: Math.round(tStar * 0.5) });
    const windowRes = analyzeWeibullMaintenance({
      ...base,
      operatingHours: Math.round(tStar * 0.92),
    });
    const overdue = analyzeWeibullMaintenance({ ...base, operatingHours: Math.round(tStar * 1.15) });

    expect(nominal.pmActionStatus).toBe('NOMINAL');
    expect(nominal.hoursUntilOptimalPm).toBeGreaterThan(0);
    expect(windowRes.pmActionStatus).toBe('SCHEDULE_WINDOW');
    expect(overdue.pmActionStatus).toBe('OVERDUE_PM');
    expect(overdue.hoursUntilOptimalPm).toBeLessThan(0);
  });

  it('produces valid survival curves, USD/VND savings parity, and positive avoided downtime across all 4 factory assets', () => {
    const assetIds: WeibullAssetId[] = [
      'cnc-spindle-bearing',
      'robot-harmonic-drive',
      'hydraulic-servo-press',
      'optical-qa-laser',
    ];
    expect(WEIBULL_ASSET_PRESETS).toHaveLength(4);

    for (const id of assetIds) {
      const res = analyzeWeibullMaintenance(createWeibullInputFromPreset(id));
      expect(res.curve).toHaveLength(61);
      expect(res.curve[0].survivalPct).toBe(100);
      expect(res.curve[60].survivalPct).toBeLessThan(res.curve[0].survivalPct);
      expect(res.pmOptimizationBeneficial).toBe(true);
      expect(res.annualAvoidedDowntimeSavingsUsd).toBeGreaterThan(0);
      expect(res.annualAvoidedDowntimeSavingsVnd).toBe(
        res.annualAvoidedDowntimeSavingsUsd * USD_EXCHANGE_RATE_VND,
      );
      expect(res.avoidedDowntimeHoursPerYear).toBeGreaterThan(0);
    }
  });
});

describe('reliabilityEnergyEngine — Part 2: ISO 50001 EVN 3-Tier & BESS Peak-Shaving Optimizer', () => {
  it('maps all 24 hours to official Vietnam EVN 3-tier industrial tariff windows and rates', () => {
    for (const h of [22, 23, 0, 1, 2, 3]) {
      expect(getIso50001TariffTier(h)).toBe('off-peak');
      expect(getIso50001TariffRateVnd('off-peak')).toBe(ISO50001_EVN_TARIFF_VND_KWH.offPeak);
      expect(getIso50001TariffRateVnd('off-peak')).toBe(1_146);
    }
    for (const h of [10, 11, 17, 18, 19]) {
      expect(getIso50001TariffTier(h)).toBe('super-peak');
      expect(getIso50001TariffRateVnd('super-peak')).toBe(3_171);
    }
    for (const h of [4, 5, 6, 7, 8, 9, 12, 13, 14, 15, 16, 20, 21]) {
      expect(getIso50001TariffTier(h)).toBe('normal');
      expect(getIso50001TariffRateVnd('normal')).toBe(1_738);
    }
  });

  it('conserves instantaneous AC bus energy at every single hour of the 24-hour dispatch', () => {
    const configs: Iso50001BessInput[] = [
      DEFAULT_ISO50001_BESS_INPUT,
      { factoryPeakLoadKw: 200, rooftopSolarKwp: 1000, bessCapacityKwh: 500, roundTripEfficiencyPct: 90 },
      { factoryPeakLoadKw: 2000, rooftopSolarKwp: 0, bessCapacityKwh: 2000, roundTripEfficiencyPct: 85 },
      { factoryPeakLoadKw: 1200, rooftopSolarKwp: 750, bessCapacityKwh: 1500, roundTripEfficiencyPct: 95 },
      { factoryPeakLoadKw: 600, rooftopSolarKwp: 0, bessCapacityKwh: 0, roundTripEfficiencyPct: 92 },
    ];

    for (const cfg of configs) {
      const res = optimizeIso50001Bess(cfg);
      expect(res.hourly).toHaveLength(24);
      for (const h of res.hourly) {
        const supplyKw = h.netGridImportKw + h.solarGenKw + h.bessDischargeKw;
        const demandKw = h.factoryLoadKw + h.bessChargeKw + h.solarCurtailedKw;
        expect(Math.abs(supplyKw - demandKw)).toBeLessThan(0.05);
        expect(h.netGridImportKw).toBeGreaterThanOrEqual(0);
        expect(h.bessChargeKw).toBeGreaterThanOrEqual(0);
        expect(h.bessDischargeKw).toBeGreaterThanOrEqual(0);
        expect(h.solarCurtailedKw).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it('strictly conserves 24-hour system energy balance with near-zero residual across all scenarios', () => {
    const configs: Iso50001BessInput[] = [
      DEFAULT_ISO50001_BESS_INPUT,
      { factoryPeakLoadKw: 250, rooftopSolarKwp: 900, bessCapacityKwh: 400, roundTripEfficiencyPct: 88 },
      { factoryPeakLoadKw: 1800, rooftopSolarKwp: 200, bessCapacityKwh: 1800, roundTripEfficiencyPct: 94 },
      { factoryPeakLoadKw: 1000, rooftopSolarKwp: 0, bessCapacityKwh: 1200, roundTripEfficiencyPct: 85 },
    ];

    for (const cfg of configs) {
      const res = optimizeIso50001Bess(cfg);
      expect(res.energyBalanceResidualKwh).toBeLessThan(0.01);
      const lhs = res.dailyGridImportKwh + res.dailySolarGenKwh;
      const rhs =
        res.dailyLoadKwh +
        res.dailySolarCurtailedKwh +
        res.dailyBessLossesKwh +
        res.deltaStoredEnergyKwh;
      expect(Math.abs(lhs - rhs)).toBeLessThan(0.5);
    }
  });

  it('strictly enforces BESS State-of-Charge bounds [10%..100%] at every hour when BESS is installed', () => {
    const configs: Iso50001BessInput[] = [
      DEFAULT_ISO50001_BESS_INPUT,
      { factoryPeakLoadKw: 2000, rooftopSolarKwp: 0, bessCapacityKwh: 200, roundTripEfficiencyPct: 85 },
      { factoryPeakLoadKw: 200, rooftopSolarKwp: 1000, bessCapacityKwh: 2000, roundTripEfficiencyPct: 95 },
      { factoryPeakLoadKw: 900, rooftopSolarKwp: 400, bessCapacityKwh: 1000, roundTripEfficiencyPct: 90 },
    ];

    for (const cfg of configs) {
      const res = optimizeIso50001Bess(cfg);
      expect(res.minSocPct).toBeGreaterThanOrEqual(ISO50001_MIN_SOC_PCT - 0.01);
      expect(res.maxSocPct).toBeLessThanOrEqual(ISO50001_MAX_SOC_PCT + 0.01);

      for (const h of res.hourly) {
        expect(h.socStartPct).toBeGreaterThanOrEqual(ISO50001_MIN_SOC_PCT - 0.01);
        expect(h.socStartPct).toBeLessThanOrEqual(ISO50001_MAX_SOC_PCT + 0.01);
        expect(h.socEndPct).toBeGreaterThanOrEqual(ISO50001_MIN_SOC_PCT - 0.01);
        expect(h.socEndPct).toBeLessThanOrEqual(ISO50001_MAX_SOC_PCT + 0.01);
      }
    }
  });

  it('charges BESS only during EVN off-peak or solar surplus and discharges only during super-peak', () => {
    const res = optimizeIso50001Bess({
      factoryPeakLoadKw: 700,
      rooftopSolarKwp: 900,
      bessCapacityKwh: 1000,
      roundTripEfficiencyPct: 92,
    });

    for (const h of res.hourly) {
      if (h.bessDischargeKw > 0) {
        expect(h.tariffTier).toBe('super-peak');
      }
      if (h.bessChargeKw > 0) {
        const isOffPeak = h.tariffTier === 'off-peak';
        const isSolarSurplus = h.solarGenKw > h.factoryLoadKw;
        expect(isOffPeak || isSolarSurplus).toBe(true);
      }
    }

    expect(res.dailyBessChargedKwh).toBeGreaterThan(100);
    expect(res.dailyBessDischargedKwh).toBeGreaterThan(100);
  });

  it('achieves positive monthly cost savings and positive peak demand shaving with BESS-only (zero solar)', () => {
    const res = optimizeIso50001Bess({
      factoryPeakLoadKw: 900,
      rooftopSolarKwp: 0,
      bessCapacityKwh: 1000,
      roundTripEfficiencyPct: 92,
    });

    expect(res.dailySolarGenKwh).toBe(0);
    expect(res.monthlySavingsVnd).toBeGreaterThan(0);
    expect(res.monthlySavingsPct).toBeGreaterThan(2);
    expect(res.peakDemandShavingKw).toBeGreaterThan(50);
    expect(res.superPeakShavingKw).toBeGreaterThan(50);
    expect(res.bessCapexPaybackYears).toBeGreaterThan(0);
    expect(res.bessCapexPaybackYears).toBeLessThan(15);
  });

  it('achieves higher savings and peak shaving with Solar + BESS compared to Solar-only', () => {
    const solarOnly = optimizeIso50001Bess({
      factoryPeakLoadKw: 850,
      rooftopSolarKwp: 500,
      bessCapacityKwh: 0,
      roundTripEfficiencyPct: 92,
    });
    const solarPlusBess = optimizeIso50001Bess({
      factoryPeakLoadKw: 850,
      rooftopSolarKwp: 500,
      bessCapacityKwh: 1000,
      roundTripEfficiencyPct: 92,
    });

    expect(solarPlusBess.monthlySavingsVnd).toBeGreaterThan(solarOnly.monthlySavingsVnd);
    expect(solarPlusBess.superPeakShavingKw).toBeGreaterThan(solarOnly.superPeakShavingKw);
    expect(solarPlusBess.peakDemandShavingKw).toBeGreaterThan(solarOnly.peakDemandShavingKw);
    expect(solarPlusBess.superPeakEnergyShavedPct).toBeGreaterThan(
      solarOnly.superPeakEnergyShavedPct,
    );
  });

  it('reduces BESS losses and increases monthly savings as round-trip efficiency increases from 85% to 95%', () => {
    const rte85 = optimizeIso50001Bess({
      factoryPeakLoadKw: 1000,
      rooftopSolarKwp: 400,
      bessCapacityKwh: 1200,
      roundTripEfficiencyPct: 85,
    });
    const rte95 = optimizeIso50001Bess({
      factoryPeakLoadKw: 1000,
      rooftopSolarKwp: 400,
      bessCapacityKwh: 1200,
      roundTripEfficiencyPct: 95,
    });

    expect(rte95.dailyBessLossesKwh).toBeLessThan(rte85.dailyBessLossesKwh);
    expect(rte95.monthlySavingsVnd).toBeGreaterThan(rte85.monthlySavingsVnd);
  });

  it('absorbs midday rooftop solar surplus into BESS when solar generation exceeds factory load', () => {
    const res = optimizeIso50001Bess({
      factoryPeakLoadKw: 500,
      rooftopSolarKwp: 700,
      bessCapacityKwh: 800,
      roundTripEfficiencyPct: 92,
    });

    const middayHours = res.hourly.filter((h) => h.hour >= 11 && h.hour <= 14);
    expect(middayHours.some((h) => h.solarGenKw > h.factoryLoadKw)).toBe(true);
    expect(middayHours.some((h) => h.bessChargeKw > 0)).toBe(true);
  });

  it('curtails excess solar cleanly without violating conservation or SoC ceiling when solar vastly exceeds load + BESS', () => {
    const res = optimizeIso50001Bess({
      factoryPeakLoadKw: 300,
      rooftopSolarKwp: 900,
      bessCapacityKwh: 800,
      roundTripEfficiencyPct: 92,
    });

    const solarSurplusHours = res.hourly.filter((h) => h.solarGenKw > h.factoryLoadKw);
    expect(solarSurplusHours.some((h) => h.bessChargeKw > 0)).toBe(true);
    expect(res.dailySolarCurtailedKwh).toBeGreaterThan(0);
    expect(res.maxSocPct).toBeLessThanOrEqual(ISO50001_MAX_SOC_PCT + 0.01);
    expect(res.energyBalanceResidualKwh).toBeLessThan(0.01);
  });

  it('returns exact zero savings, zero CO2e avoided, and zero payback when Solar=0 and BESS=0', () => {
    const res = optimizeIso50001Bess({
      factoryPeakLoadKw: 800,
      rooftopSolarKwp: 0,
      bessCapacityKwh: 0,
      roundTripEfficiencyPct: 92,
    });

    expect(res.monthlySavingsVnd).toBe(0);
    expect(res.monthlySavingsPct).toBe(0);
    expect(res.peakDemandShavingKw).toBe(0);
    expect(res.superPeakShavingKw).toBe(0);
    expect(res.annualScope2Co2AvoidedTonnes).toBe(0);
    expect(res.totalCapexVnd).toBe(0);
    expect(res.bessCapexPaybackYears).toBe(0);
    expect(res.totalMicrogridPaybackYears).toBe(0);
    expect(res.minSocPct).toBe(0);
    expect(res.maxSocPct).toBe(0);
  });

  it('reaches cyclic steady-state midnight SoC with minimal day-over-day storage drift', () => {
    const res = optimizeIso50001Bess(DEFAULT_ISO50001_BESS_INPUT);
    expect(Math.abs(res.deltaStoredEnergyKwh)).toBeLessThan(1.0);
  });

  it('computes substantial Scope-2 CO2e avoidance and realistic EPC payback for baseline factory', () => {
    const res = optimizeIso50001Bess(DEFAULT_ISO50001_BESS_INPUT);
    expect(res.annualScope2Co2AvoidedTonnes).toBeGreaterThan(450);
    expect(res.totalMicrogridPaybackYears).toBeGreaterThan(1.5);
    expect(res.totalMicrogridPaybackYears).toBeLessThan(8.0);
    expect(res.bessCapexPaybackYears).toBeGreaterThan(1.5);
    expect(res.bessCapexPaybackYears).toBeLessThan(10.0);
    expect(res.annualSavingsUsd).toBeGreaterThan(80_000);
  });

  it('clamps out-of-range inputs safely within ISO 50001 engineering envelopes', () => {
    const clampedLow = optimizeIso50001Bess({
      factoryPeakLoadKw: 10,
      rooftopSolarKwp: -50,
      bessCapacityKwh: -100,
      roundTripEfficiencyPct: 50,
    });
    expect(clampedLow.factoryPeakLoadKw).toBe(200);
    expect(clampedLow.rooftopSolarKwp).toBe(0);
    expect(clampedLow.bessCapacityKwh).toBe(0);
    expect(clampedLow.roundTripEfficiencyPct).toBe(85);

    const clampedHigh = optimizeIso50001Bess({
      factoryPeakLoadKw: 9999,
      rooftopSolarKwp: 9999,
      bessCapacityKwh: 9999,
      roundTripEfficiencyPct: 120,
    });
    expect(clampedHigh.factoryPeakLoadKw).toBe(2000);
    expect(clampedHigh.rooftopSolarKwp).toBe(1000);
    expect(clampedHigh.bessCapacityKwh).toBe(2000);
    expect(clampedHigh.roundTripEfficiencyPct).toBe(95);
  });

  it('scales baseline peak demand linearly with factoryPeakLoadKw', () => {
    const small = optimizeIso50001Bess({
      factoryPeakLoadKw: 400,
      rooftopSolarKwp: 0,
      bessCapacityKwh: 0,
      roundTripEfficiencyPct: 92,
    });
    const large = optimizeIso50001Bess({
      factoryPeakLoadKw: 1600,
      rooftopSolarKwp: 0,
      bessCapacityKwh: 0,
      roundTripEfficiencyPct: 92,
    });

    expect(small.baselinePeakDemandKw).toBe(400);
    expect(large.baselinePeakDemandKw).toBe(1600);
    expect(large.monthlyBaselineCostVnd).toBeCloseTo(small.monthlyBaselineCostVnd * 4, -3);
  });
});
