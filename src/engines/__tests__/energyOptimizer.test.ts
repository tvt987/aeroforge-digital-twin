import { describe, expect, it } from 'vitest';
import {
  BESS_CAPEX_VND_PER_KWH,
  computeEnergyOptimization,
  EVN_TARIFF_VND_KWH,
  getEvnTariffRateVnd,
  getEvnTariffTierForHour,
  SOLAR_CAPEX_VND_PER_KWP,
  VIETNAM_GRID_EMISSION_KG_PER_KWH,
} from '../energyOptimizer';

describe('Vietnam EVN 3-Tier Industrial Tariff & Rooftop Solar BESS Optimizer', () => {
  it('classifies Vietnam EVN off-peak hours (22:00 - 03:59) at 1,100 VND/kWh', () => {
    for (const h of [22, 23, 0, 1, 2, 3]) {
      expect(getEvnTariffTierForHour(h)).toBe('off-peak');
      expect(getEvnTariffRateVnd(getEvnTariffTierForHour(h))).toBe(EVN_TARIFF_VND_KWH.offPeak);
    }
  });

  it('classifies Vietnam EVN peak hours (10-11 & 17-19) at 3,171 VND/kWh', () => {
    for (const h of [10, 11, 17, 18, 19]) {
      expect(getEvnTariffTierForHour(h)).toBe('peak');
      expect(getEvnTariffRateVnd(getEvnTariffTierForHour(h))).toBe(EVN_TARIFF_VND_KWH.peak);
    }
  });

  it('classifies Vietnam EVN normal hours at 1,738 VND/kWh', () => {
    for (const h of [4, 7, 9, 13, 16, 20, 21]) {
      expect(getEvnTariffTierForHour(h)).toBe('normal');
      expect(getEvnTariffRateVnd(getEvnTariffTierForHour(h))).toBe(EVN_TARIFF_VND_KWH.normal);
    }
  });

  it('handles negative and >=24 wrap-around hour inputs cleanly', () => {
    expect(getEvnTariffTierForHour(-1)).toBe('off-peak');
    expect(getEvnTariffTierForHour(24)).toBe('off-peak');
    expect(getEvnTariffTierForHour(35)).toBe('peak');
  });

  it('outputs exactly 24 hourly records with non-negative grid demand', () => {
    const res = computeEnergyOptimization({
      solarKwp: 450,
      bessKwh: 500,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });
    expect(res.hourly).toHaveLength(24);
    for (const h of res.hourly) {
      expect(h.netGridKw).toBeGreaterThanOrEqual(0);
      expect(h.factoryLoadKw).toBeGreaterThan(0);
      expect(h.solarGenKw).toBeGreaterThanOrEqual(0);
    }
  });

  it('generates zero solar PV at midnight and peak solar around noon', () => {
    const res = computeEnergyOptimization({
      solarKwp: 500,
      bessKwh: 400,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });
    expect(res.hourly[0].solarGenKw).toBe(0);
    expect(res.hourly[23].solarGenKw).toBe(0);
    expect(res.hourly[11].solarGenKw).toBeGreaterThan(400);
  });

  it('monotonically increases monthly VND savings & CO2e avoided as Solar kWp rises', () => {
    const s200 = computeEnergyOptimization({
      solarKwp: 200,
      bessKwh: 400,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });
    const s600 = computeEnergyOptimization({
      solarKwp: 600,
      bessKwh: 400,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });
    const s950 = computeEnergyOptimization({
      solarKwp: 950,
      bessKwh: 400,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });

    expect(s600.monthlySavingsVnd).toBeGreaterThan(s200.monthlySavingsVnd);
    expect(s950.monthlySavingsVnd).toBeGreaterThan(s600.monthlySavingsVnd);
    expect(s600.annualCo2AvoidedTons).toBeGreaterThan(s200.annualCo2AvoidedTons);
  });

  it('improves EVN peak shaving percentage when LFP BESS storage is added', () => {
    const noBess = computeEnergyOptimization({
      solarKwp: 400,
      bessKwh: 0,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });
    const withBess = computeEnergyOptimization({
      solarKwp: 400,
      bessKwh: 900,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });

    expect(withBess.peakShavingPct).toBeGreaterThan(noBess.peakShavingPct);
    expect(withBess.monthlySavingsVnd).toBeGreaterThan(noBess.monthlySavingsVnd);
  });

  it('discharges BESS during evening EVN peak hours (17:00 - 19:00) when battery is installed', () => {
    const res = computeEnergyOptimization({
      solarKwp: 450,
      bessKwh: 800,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });
    const eveningPeakDischarge =
      res.hourly[17].bessDispatchKw +
      res.hourly[18].bessDispatchKw +
      res.hourly[19].bessDispatchKw;
    expect(eveningPeakDischarge).toBeGreaterThan(100);
  });

  it('computes exact turnkey EPC Capex and realistic industrial payback years', () => {
    const solarKwp = 500;
    const bessKwh = 400;
    const res = computeEnergyOptimization({
      solarKwp,
      bessKwh,
      shiftUtilizationPct: 85,
      activeFaultPenaltyKw: 0,
    });
    expect(res.capexVnd).toBe(
      solarKwp * SOLAR_CAPEX_VND_PER_KWP + bessKwh * BESS_CAPEX_VND_PER_KWH,
    );
    expect(res.paybackYears).toBeGreaterThan(2);
    expect(res.paybackYears).toBeLessThan(12);
    expect(res.annualSavingsVnd).toBe(res.monthlySavingsVnd * 12);
  });

  it('scales baseline electricity cost upward when shift utilization or fault penalty rises', () => {
    const lowShift = computeEnergyOptimization({
      solarKwp: 450,
      bessKwh: 500,
      shiftUtilizationPct: 65,
      activeFaultPenaltyKw: 0,
    });
    const highShift = computeEnergyOptimization({
      solarKwp: 450,
      bessKwh: 500,
      shiftUtilizationPct: 100,
      activeFaultPenaltyKw: 0,
    });
    const faulted = computeEnergyOptimization({
      solarKwp: 450,
      bessKwh: 500,
      shiftUtilizationPct: 100,
      activeFaultPenaltyKw: 65,
    });

    expect(highShift.monthlyBaselineVnd).toBeGreaterThan(lowShift.monthlyBaselineVnd);
    expect(faulted.monthlyBaselineVnd).toBeGreaterThan(highShift.monthlyBaselineVnd);
  });

  it('clamps extreme out-of-range solar and BESS inputs cleanly', () => {
    const res = computeEnergyOptimization({
      solarKwp: 9999,
      bessKwh: -500,
      shiftUtilizationPct: 150,
      activeFaultPenaltyKw: -20,
    });
    expect(res.capexVnd).toBe(1000 * SOLAR_CAPEX_VND_PER_KWP);
    expect(res.savingsPct).toBeGreaterThan(0);
    expect(res.savingsPct).toBeLessThanOrEqual(100);
    expect(VIETNAM_GRID_EMISSION_KG_PER_KWH).toBeCloseTo(0.6766, 4);
  });
});
