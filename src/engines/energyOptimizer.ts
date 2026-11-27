import type {
  EnergyOptimizerInput,
  EnergyOptimizerResult,
  EvnTariffTier,
  HourlyEnergyPoint,
} from '../types/factory';

/**
 * Official Vietnam EVN 3-Tier Industrial Production Electricity Tariffs (22kV - 110kV level, VND/kWh).
 * - Giờ Thấp Điểm (Off-Peak): 22:00 - 04:00
 * - Giờ Bình Thường (Normal): 04:00 - 09:30, 11:30 - 17:00, 20:00 - 22:00
 * - Giờ Cao Điểm (Peak): 09:30 - 11:30, 17:00 - 20:00
 */
export const EVN_TARIFF_VND_KWH = {
  offPeak: 1_100,
  normal: 1_738,
  peak: 3_171,
} as const;

// Vietnam MONRE national grid CO2 emission factor (kg CO2e / kWh)
export const VIETNAM_GRID_EMISSION_KG_PER_KWH = 0.6766;

// Turnkey industrial EPC Capex estimates in Vietnam (VND)
export const SOLAR_CAPEX_VND_PER_KWP = 13_800_000;
export const BESS_CAPEX_VND_PER_KWH = 7_400_000;

/**
 * Returns the Vietnam EVN industrial 3-tier tariff band for each hour (0..23).
 * Note: hour 9 represents 09:00-10:00 (split half normal / half peak -> weighted peak band at 10-11, 17-19).
 */
export function getEvnTariffTierForHour(hour: number): EvnTariffTier {
  const h = ((Math.floor(hour) % 24) + 24) % 24;
  if (h >= 22 || h < 4) return 'off-peak';
  if ((h >= 10 && h < 12) || (h >= 17 && h < 20)) return 'peak';
  return 'normal';
}

export function getEvnTariffRateVnd(tier: EvnTariffTier): number {
  if (tier === 'off-peak') return EVN_TARIFF_VND_KWH.offPeak;
  if (tier === 'peak') return EVN_TARIFF_VND_KWH.peak;
  return EVN_TARIFF_VND_KWH.normal;
}

// Normalized hourly factory load shape for a 3-shift aerospace CNC plant (base ~580 kW peak)
const BASE_FACTORY_LOAD_KW: readonly number[] = [
  245, 240, 238, 242, 275, 330, 420, 515, 565, 590, 610, 595,
  520, 575, 605, 615, 595, 580, 540, 485, 415, 355, 290, 260,
];

// Normalized Southern Vietnam (HCMC / Binh Duong / Dong Nai) solar irradiance bell curve (sum ~= 4.65 PSH/day)
const SOLAR_CAPACITY_FACTOR: readonly number[] = [
  0.0, 0.0, 0.0, 0.0, 0.0, 0.02, 0.12, 0.31, 0.52, 0.71, 0.84, 0.91,
  0.88, 0.79, 0.65, 0.48, 0.28, 0.10, 0.01, 0.0, 0.0, 0.0, 0.0, 0.0,
];

/**
 * Simulates 24-hour Vietnam EVN 3-tier industrial energy optimization with Rooftop Solar PV
 * and intelligent BESS peak-shaving dispatch (charge during off-peak/surplus, discharge during EVN peak hours).
 */
export function computeEnergyOptimization(
  input: EnergyOptimizerInput,
): EnergyOptimizerResult {
  const solarKwp = Math.min(1000, Math.max(100, input.solarKwp));
  const bessKwh = Math.min(1200, Math.max(0, input.bessKwh));
  const shiftScale = Math.min(100, Math.max(60, input.shiftUtilizationPct)) / 100;
  const faultPenaltyKw = Math.max(0, input.activeFaultPenaltyKw);

  const usableBessKwh = bessKwh * 0.85; // 85% DoD lithium iron phosphate (LFP)
  const maxBessPowerKw = bessKwh * 0.5; // 0.5C charge/discharge inverter rating
  const roundTripEff = 0.92;
  let storedKwh = usableBessKwh * 0.35; // Starting midnight SOC

  const hourly: HourlyEnergyPoint[] = [];

  let dailyLoadKwh = 0;
  let dailySolarKwh = 0;
  let dailySolarConsumedKwh = 0;
  let dailyBaselineVnd = 0;
  let dailyOptimizedVnd = 0;
  let peakGridBaselineKwh = 0;
  let peakGridOptimizedKwh = 0;

  for (let hour = 0; hour < 24; hour += 1) {
    const tariffTier = getEvnTariffTierForHour(hour);
    const tariffVndPerKwh = getEvnTariffRateVnd(tariffTier);

    const factoryLoadKw =
      Math.round((BASE_FACTORY_LOAD_KW[hour] * shiftScale + faultPenaltyKw) * 10) / 10;
    const solarGenKw =
      Math.round(solarKwp * SOLAR_CAPACITY_FACTOR[hour] * 10) / 10;

    let bessDispatchKw = 0;
    const netAfterSolar = factoryLoadKw - solarGenKw;

    if (usableBessKwh > 0) {
      if (netAfterSolar < 0) {
        // Absorb free rooftop solar surplus into BESS
        const surplusKw = -netAfterSolar;
        const roomKwh = Math.max(0, usableBessKwh - storedKwh);
        const chargeKw = Math.min(surplusKw, maxBessPowerKw, roomKwh / roundTripEff);
        storedKwh += chargeKw * roundTripEff;
        bessDispatchKw = -chargeKw;
      } else if (tariffTier === 'peak') {
        // Peak shaving during expensive EVN 3,171 VND/kWh windows!
        const dischargeKw = Math.min(netAfterSolar, maxBessPowerKw, storedKwh);
        storedKwh -= dischargeKw;
        bessDispatchKw = dischargeKw;
      } else if (tariffTier === 'off-peak') {
        // Pre-charge from cheap 1,100 VND/kWh off-peak grid to prepare for morning peak
        const targetSoc = usableBessKwh * 0.92;
        if (storedKwh < targetSoc) {
          const needed = (targetSoc - storedKwh) / roundTripEff;
          const chargeKw = Math.min(maxBessPowerKw * 0.65, needed);
          storedKwh += chargeKw * roundTripEff;
          bessDispatchKw = -chargeKw;
        }
      }
    }

    const netGridKw = Math.max(
      0,
      Math.round((factoryLoadKw - solarGenKw - bessDispatchKw) * 10) / 10,
    );

    const baselineCostVnd = Math.round(factoryLoadKw * tariffVndPerKwh);
    const optimizedCostVnd = Math.round(netGridKw * tariffVndPerKwh);

    const solarUsedDirect = Math.min(factoryLoadKw, solarGenKw);
    const solarStored = netAfterSolar < 0 ? Math.min(-netAfterSolar, -bessDispatchKw) : 0;

    dailyLoadKwh += factoryLoadKw;
    dailySolarKwh += solarGenKw;
    dailySolarConsumedKwh += solarUsedDirect + solarStored;
    dailyBaselineVnd += baselineCostVnd;
    dailyOptimizedVnd += optimizedCostVnd;

    if (tariffTier === 'peak') {
      peakGridBaselineKwh += factoryLoadKw;
      peakGridOptimizedKwh += netGridKw;
    }

    hourly.push({
      hour,
      tariffTier,
      tariffVndPerKwh,
      factoryLoadKw,
      solarGenKw,
      bessDispatchKw: Math.round(bessDispatchKw * 10) / 10,
      netGridKw,
      baselineCostVnd,
      optimizedCostVnd,
    });
  }

  // 26 industrial production days per month (312 operating days/year)
  const workingDaysPerMonth = 26;
  const monthlyBaselineVnd = Math.round(dailyBaselineVnd * workingDaysPerMonth);
  const monthlyOptimizedVnd = Math.round(dailyOptimizedVnd * workingDaysPerMonth);
  const monthlySavingsVnd = Math.max(0, monthlyBaselineVnd - monthlyOptimizedVnd);
  const annualSavingsVnd = monthlySavingsVnd * 12;

  const savingsPct =
    monthlyBaselineVnd > 0
      ? Math.round((monthlySavingsVnd / monthlyBaselineVnd) * 1000) / 10
      : 0;

  const peakShavingPct =
    peakGridBaselineKwh > 0
      ? Math.round(
          ((peakGridBaselineKwh - peakGridOptimizedKwh) / peakGridBaselineKwh) * 1000,
        ) / 10
      : 0;

  const solarSelfConsumptionPct =
    dailySolarKwh > 0
      ? Math.min(100, Math.round((dailySolarConsumedKwh / dailySolarKwh) * 1000) / 10)
      : 0;

  const annualSolarUsedKwh = dailySolarConsumedKwh * 312;
  const annualCo2AvoidedTons =
    Math.round(((annualSolarUsedKwh * VIETNAM_GRID_EMISSION_KG_PER_KWH) / 1000) * 10) / 10;

  const capexVnd = Math.round(
    solarKwp * SOLAR_CAPEX_VND_PER_KWP + bessKwh * BESS_CAPEX_VND_PER_KWH,
  );
  const paybackYears =
    annualSavingsVnd > 0
      ? Math.round((capexVnd / annualSavingsVnd) * 10) / 10
      : 0;

  return {
    hourly,
    dailyLoadKwh: Math.round(dailyLoadKwh),
    dailySolarKwh: Math.round(dailySolarKwh),
    monthlyBaselineVnd,
    monthlyOptimizedVnd,
    monthlySavingsVnd,
    annualSavingsVnd,
    savingsPct,
    peakShavingPct,
    solarSelfConsumptionPct,
    annualCo2AvoidedTons,
    capexVnd,
    paybackYears,
  };
}
