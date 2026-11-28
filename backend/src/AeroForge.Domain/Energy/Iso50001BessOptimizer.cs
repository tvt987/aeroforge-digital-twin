using AeroForge.Domain.Reliability;

namespace AeroForge.Domain.Energy;

public sealed record Iso50001BessOptimizeRequest(
    double FactoryPeakLoadKw = 850.0,
    double RooftopSolarKwp = 500.0,
    double BessCapacityKwh = 800.0,
    double RoundTripEfficiencyPct = 92.0,
    WeibullMaintenanceRequest? AssetReliability = null
);

public sealed record Iso50001HourlyDispatchPoint(
    int Hour,
    string TariffTier,
    int TariffVndPerKwh,
    double FactoryLoadKw,
    double SolarGenKw,
    double SolarSelfConsumedKw,
    double SolarCurtailedKw,
    double BessChargeKw,
    double BessDischargeKw,
    double BessLossKw,
    double NetGridImportKw,
    double SocStartPct,
    double SocEndPct,
    long BaselineCostVnd,
    long OptimizedCostVnd
);

public sealed record Iso50001BessOptimizeResponse(
    double FactoryPeakLoadKw,
    double RooftopSolarKwp,
    double BessCapacityKwh,
    double RoundTripEfficiencyPct,
    IReadOnlyList<Iso50001HourlyDispatchPoint> Hourly,
    double DailyLoadKwh,
    double DailySolarGenKwh,
    double DailySolarConsumedKwh,
    double DailySolarCurtailedKwh,
    double DailyGridImportKwh,
    double DailyBessChargedKwh,
    double DailyBessDischargedKwh,
    double DailyBessLossesKwh,
    double DeltaStoredEnergyKwh,
    double EnergyBalanceResidualKwh,
    double MinSocPct,
    double MaxSocPct,
    double BaselinePeakDemandKw,
    double OptimizedPeakDemandKw,
    double PeakDemandShavingKw,
    double SuperPeakBaselineKw,
    double SuperPeakOptimizedKw,
    double SuperPeakShavingKw,
    double SuperPeakEnergyShavedPct,
    long MonthlyBaselineCostVnd,
    long MonthlyOptimizedCostVnd,
    long MonthlySavingsVnd,
    double MonthlySavingsPct,
    long AnnualSavingsVnd,
    long AnnualSavingsUsd,
    double AnnualScope2Co2AvoidedTonnes,
    long SolarCapexVnd,
    long BessCapexVnd,
    long TotalCapexVnd,
    double BessCapexPaybackYears,
    double TotalMicrogridPaybackYears,
    WeibullMaintenanceResponse? AssetReliability = null
);

public interface IIso50001BessOptimizerService
{
    Iso50001BessOptimizeResponse Optimize(Iso50001BessOptimizeRequest request);
}

public sealed class Iso50001BessOptimizerService : IIso50001BessOptimizerService
{
    public Iso50001BessOptimizeResponse Optimize(Iso50001BessOptimizeRequest request) =>
        Iso50001BessOptimizer.Optimize(request);
}

public static class Iso50001BessOptimizer
{
    public const int OffPeakVndKwh = 1_146;
    public const int NormalVndKwh = 1_738;
    public const int SuperPeakVndKwh = 3_171;

    public const double MinSocPct = 10.0;
    public const double MaxSocPct = 100.0;
    public const int WorkingDaysPerMonth = 26;
    public const int WorkingDaysPerYear = 312;
    public const double GridCo2KgPerKwh = 0.6766;
    public const double PeakerCo2DeltaKgPerKwh = 0.14;
    public const long SolarCapexVndPerKwp = 13_800_000;
    public const long BessCapexVndPerKwh = 4_500_000;
    public const double UsdExchangeRateVnd = 25_400.0;

    private static readonly double[] LoadProfile24H =
    [
        0.40, 0.38, 0.38, 0.39,
        0.46, 0.56, 0.68, 0.80,
        0.88, 0.92,
        1.00, 0.97,
        0.84, 0.88, 0.90, 0.91, 0.90,
        0.98, 0.95, 0.88,
        0.76, 0.64,
        0.46, 0.42
    ];

    private static readonly double[] SolarProfile24H =
    [
        0.00, 0.00, 0.00, 0.00, 0.00, 0.02,
        0.12, 0.31, 0.52, 0.72, 0.85, 0.92,
        0.90, 0.81, 0.67, 0.49, 0.28, 0.09,
        0.01, 0.00, 0.00, 0.00, 0.00, 0.00
    ];

    public static string GetTariffTierForHour(int hour)
    {
        var h = ((hour % 24) + 24) % 24;
        if (h >= 22 || h < 4) return "off-peak";
        if ((h >= 10 && h < 12) || (h >= 17 && h < 20)) return "super-peak";
        return "normal";
    }

    public static int GetTariffRateVnd(string tier) => tier switch
    {
        "off-peak" => OffPeakVndKwh,
        "super-peak" => SuperPeakVndKwh,
        _ => NormalVndKwh
    };

    private sealed record SingleDayDispatchRun(
        IReadOnlyList<Iso50001HourlyDispatchPoint> Hourly,
        double DailyLoadKwh,
        double DailySolarGenKwh,
        double DailySolarConsumedKwh,
        double DailySolarCurtailedKwh,
        double DailyGridImportKwh,
        double DailyBessChargedKwh,
        double DailyBessDischargedKwh,
        double DailyBessLossesKwh,
        double StartStoredKwh,
        double EndStoredKwh,
        double MinSocPct,
        double MaxSocPct,
        double DailyBaselineCostVnd,
        double DailyOptimizedCostVnd,
        double BaselinePeakKw,
        double OptimizedPeakKw,
        double SuperPeakBaselineMaxKw,
        double SuperPeakOptimizedMaxKw,
        double SuperPeakBaselineKwh,
        double SuperPeakOptimizedKwh,
        double SolarStoredInBessKwh
    );

    private static SingleDayDispatchRun ExecuteSingleDayDispatch(
        double factoryPeakLoadKw,
        double rooftopSolarKwp,
        double bessKwh,
        double rteFraction,
        double initialStoredKwh)
    {
        var minStoredKwh = bessKwh * (MinSocPct / 100.0);
        var maxStoredKwh = bessKwh * (MaxSocPct / 100.0);
        var usableSpanKwh = Math.Max(0.0, maxStoredKwh - minStoredKwh);
        var maxPowerKw = bessKwh * 0.5;
        var etaOneWay = Math.Sqrt(rteFraction);

        var expectedMiddaySolarSurplusKwh = 0.0;
        var expectedTotalSolarSurplusKwh = 0.0;
        var expectedMorningPeakDeficitKwh = 0.0;

        for (var h = 6; h <= 17; h++)
        {
            var loadH = factoryPeakLoadKw * LoadProfile24H[h];
            var solarH = rooftopSolarKwp * SolarProfile24H[h];
            if (solarH > loadH)
            {
                expectedTotalSolarSurplusKwh += solarH - loadH;
                if (h >= 12 && h <= 16)
                {
                    expectedMiddaySolarSurplusKwh += solarH - loadH;
                }
            }
            else if (h is 10 or 11)
            {
                expectedMorningPeakDeficitKwh += loadH - solarH;
            }
        }

        var eveningReserveAboveMinKwh = Math.Max(0.0, usableSpanKwh * 0.58 - expectedMiddaySolarSurplusKwh * etaOneWay);
        var roomToLeaveForSolarKwh = Math.Min(usableSpanKwh, expectedTotalSolarSurplusKwh * etaOneWay);
        var morningDrawStoredKwh = Math.Min(usableSpanKwh, expectedMorningPeakDeficitKwh / etaOneWay);
        var offPeakTargetStoredKwh = Math.Clamp(
            maxStoredKwh - roomToLeaveForSolarKwh + morningDrawStoredKwh,
            minStoredKwh,
            maxStoredKwh);

        var storedKwh = bessKwh > 0.0 ? Math.Clamp(initialStoredKwh, minStoredKwh, maxStoredKwh) : 0.0;
        var startStoredKwh = storedKwh;

        var hourly = new List<Iso50001HourlyDispatchPoint>(24);
        var dailyLoadKwh = 0.0;
        var dailySolarGenKwh = 0.0;
        var dailySolarConsumedKwh = 0.0;
        var dailySolarCurtailedKwh = 0.0;
        var dailyGridImportKwh = 0.0;
        var dailyBessChargedKwh = 0.0;
        var dailyBessDischargedKwh = 0.0;
        var dailyBessLossesKwh = 0.0;
        var dailyBaselineCostVnd = 0.0;
        var dailyOptimizedCostVnd = 0.0;
        var baselinePeakKw = 0.0;
        var optimizedPeakKw = 0.0;
        var superPeakBaselineMaxKw = 0.0;
        var superPeakOptimizedMaxKw = 0.0;
        var superPeakBaselineKwh = 0.0;
        var superPeakOptimizedKwh = 0.0;
        var solarStoredInBessKwh = 0.0;

        var minSoc = bessKwh > 0.0 ? (storedKwh / bessKwh) * 100.0 : 0.0;
        var maxSoc = bessKwh > 0.0 ? (storedKwh / bessKwh) * 100.0 : 0.0;

        for (var hour = 0; hour < 24; hour++)
        {
            var tier = GetTariffTierForHour(hour);
            var rateVnd = GetTariffRateVnd(tier);
            var loadKw = factoryPeakLoadKw * LoadProfile24H[hour];
            var solarKw = rooftopSolarKwp * SolarProfile24H[hour];
            var netAfterSolar = loadKw - solarKw;

            var socStartPct = bessKwh > 0.0 ? (storedKwh / bessKwh) * 100.0 : 0.0;
            var bessChargeKw = 0.0;
            var bessDischargeKw = 0.0;
            var bessLossKw = 0.0;
            var solarCurtailKw = 0.0;
            var netGridImportKw = 0.0;

            if (netAfterSolar < 0.0)
            {
                var surplusKw = -netAfterSolar;
                if (bessKwh > 0.0)
                {
                    var maxRoomAcKw = Math.Max(0.0, (maxStoredKwh - storedKwh) / etaOneWay);
                    bessChargeKw = Math.Min(surplusKw, Math.Min(maxPowerKw, maxRoomAcKw));
                    var storedDelta = bessChargeKw * etaOneWay;
                    storedKwh = Math.Min(maxStoredKwh, storedKwh + storedDelta);
                    bessLossKw = Math.Max(0.0, bessChargeKw - storedDelta);
                    solarStoredInBessKwh += bessChargeKw;
                }

                solarCurtailKw = Math.Max(0.0, surplusKw - bessChargeKw);
                netGridImportKw = 0.0;
            }
            else if (tier == "super-peak")
            {
                if (bessKwh > 0.0)
                {
                    var isMorningPeak = hour < 12;
                    var floorKwh = isMorningPeak ? minStoredKwh + eveningReserveAboveMinKwh : minStoredKwh;
                    var remainingWindowHrs = isMorningPeak ? 12 - hour : 20 - hour;
                    var maxAvailableAcKwh = Math.Max(0.0, (storedKwh - floorKwh) * etaOneWay);
                    var pacedDischargeKw = maxAvailableAcKwh / Math.Max(1, remainingWindowHrs);
                    bessDischargeKw = Math.Min(
                        netAfterSolar,
                        Math.Min(maxPowerKw, Math.Min(maxAvailableAcKwh, pacedDischargeKw)));
                    var storedDrop = bessDischargeKw / etaOneWay;
                    storedKwh = Math.Max(minStoredKwh, storedKwh - storedDrop);
                    bessLossKw = Math.Max(0.0, storedDrop - bessDischargeKw);
                }

                netGridImportKw = Math.Max(0.0, netAfterSolar - bessDischargeKw);
            }
            else if (tier == "off-peak")
            {
                if (bessKwh > 0.0 && storedKwh < offPeakTargetStoredKwh)
                {
                    var remainingOffPeakHrs = hour >= 22 ? 24 - hour + 4 : 4 - hour;
                    var maxRoomAcKw = Math.Max(0.0, (offPeakTargetStoredKwh - storedKwh) / etaOneWay);
                    var pacedChargeKw = (maxRoomAcKw / Math.Max(1, remainingOffPeakHrs)) * 1.15;
                    var gridHeadroomKw = Math.Max(0.0, factoryPeakLoadKw * 0.85 - netAfterSolar);
                    bessChargeKw = Math.Min(
                        maxPowerKw,
                        Math.Min(maxRoomAcKw, Math.Min(pacedChargeKw, gridHeadroomKw)));
                    var storedDelta = bessChargeKw * etaOneWay;
                    storedKwh = Math.Min(maxStoredKwh, storedKwh + storedDelta);
                    bessLossKw = Math.Max(0.0, bessChargeKw - storedDelta);
                }

                netGridImportKw = netAfterSolar + bessChargeKw;
            }
            else
            {
                netGridImportKw = netAfterSolar;
            }

            var socEndPct = bessKwh > 0.0 ? (storedKwh / bessKwh) * 100.0 : 0.0;
            if (bessKwh > 0.0)
            {
                minSoc = Math.Min(minSoc, Math.Min(socStartPct, socEndPct));
                maxSoc = Math.Max(maxSoc, Math.Max(socStartPct, socEndPct));
            }

            var solarSelfConsumedKw = Math.Max(0.0, solarKw - solarCurtailKw);
            var baselineCostVnd = loadKw * rateVnd;
            var optimizedCostVnd = netGridImportKw * rateVnd;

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

            baselinePeakKw = Math.Max(baselinePeakKw, loadKw);
            optimizedPeakKw = Math.Max(optimizedPeakKw, netGridImportKw);

            if (tier == "super-peak")
            {
                superPeakBaselineMaxKw = Math.Max(superPeakBaselineMaxKw, loadKw);
                superPeakOptimizedMaxKw = Math.Max(superPeakOptimizedMaxKw, netGridImportKw);
                superPeakBaselineKwh += loadKw;
                superPeakOptimizedKwh += netGridImportKw;
            }

            hourly.Add(new Iso50001HourlyDispatchPoint(
                Hour: hour,
                TariffTier: tier,
                TariffVndPerKwh: rateVnd,
                FactoryLoadKw: Math.Round(loadKw, 2, MidpointRounding.AwayFromZero),
                SolarGenKw: Math.Round(solarKw, 2, MidpointRounding.AwayFromZero),
                SolarSelfConsumedKw: Math.Round(solarSelfConsumedKw, 2, MidpointRounding.AwayFromZero),
                SolarCurtailedKw: Math.Round(solarCurtailKw, 2, MidpointRounding.AwayFromZero),
                BessChargeKw: Math.Round(bessChargeKw, 2, MidpointRounding.AwayFromZero),
                BessDischargeKw: Math.Round(bessDischargeKw, 2, MidpointRounding.AwayFromZero),
                BessLossKw: Math.Round(bessLossKw, 2, MidpointRounding.AwayFromZero),
                NetGridImportKw: Math.Round(netGridImportKw, 2, MidpointRounding.AwayFromZero),
                SocStartPct: Math.Round(socStartPct, 2, MidpointRounding.AwayFromZero),
                SocEndPct: Math.Round(socEndPct, 2, MidpointRounding.AwayFromZero),
                BaselineCostVnd: (long)Math.Round(baselineCostVnd, MidpointRounding.AwayFromZero),
                OptimizedCostVnd: (long)Math.Round(optimizedCostVnd, MidpointRounding.AwayFromZero)
            ));
        }

        return new SingleDayDispatchRun(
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
            storedKwh,
            minSoc,
            maxSoc,
            dailyBaselineCostVnd,
            dailyOptimizedCostVnd,
            baselinePeakKw,
            optimizedPeakKw,
            superPeakBaselineMaxKw,
            superPeakOptimizedMaxKw,
            superPeakBaselineKwh,
            superPeakOptimizedKwh,
            solarStoredInBessKwh
        );
    }

    public static Iso50001BessOptimizeResponse Optimize(Iso50001BessOptimizeRequest rawInput)
    {
        var factoryPeakLoadKw = Math.Clamp(rawInput.FactoryPeakLoadKw, 200.0, 2_000.0);
        var rooftopSolarKwp = Math.Clamp(rawInput.RooftopSolarKwp, 0.0, 1_000.0);
        var bessCapacityKwh = Math.Clamp(rawInput.BessCapacityKwh, 0.0, 2_000.0);
        var roundTripEfficiencyPct = Math.Clamp(rawInput.RoundTripEfficiencyPct, 85.0, 95.0);
        var rteFraction = roundTripEfficiencyPct / 100.0;

        var warmup = ExecuteSingleDayDispatch(
            factoryPeakLoadKw,
            rooftopSolarKwp,
            bessCapacityKwh,
            rteFraction,
            bessCapacityKwh * 0.55);

        var run = ExecuteSingleDayDispatch(
            factoryPeakLoadKw,
            rooftopSolarKwp,
            bessCapacityKwh,
            rteFraction,
            warmup.EndStoredKwh);

        var solarOnlyRun = bessCapacityKwh > 0.0
            ? ExecuteSingleDayDispatch(factoryPeakLoadKw, rooftopSolarKwp, 0.0, rteFraction, 0.0)
            : run;

        var deltaStoredEnergyKwh = run.EndStoredKwh - run.StartStoredKwh;
        var totalInKwh = run.DailyGridImportKwh + run.DailySolarGenKwh;
        var totalOutKwh = run.DailyLoadKwh + run.DailySolarCurtailedKwh + run.DailyBessLossesKwh + deltaStoredEnergyKwh;
        var energyBalanceResidualKwh = Math.Abs(totalInKwh - totalOutKwh);

        var monthlyBaselineCostVnd = (long)Math.Round(run.DailyBaselineCostVnd * WorkingDaysPerMonth, MidpointRounding.AwayFromZero);
        var monthlyOptimizedCostVnd = (long)Math.Round(run.DailyOptimizedCostVnd * WorkingDaysPerMonth, MidpointRounding.AwayFromZero);
        var monthlySavingsVnd = Math.Max(0L, monthlyBaselineCostVnd - monthlyOptimizedCostVnd);
        var monthlySavingsPct = monthlyBaselineCostVnd > 0L
            ? Math.Round((double)monthlySavingsVnd / monthlyBaselineCostVnd * 100.0, 1, MidpointRounding.AwayFromZero)
            : 0.0;
        var annualSavingsVnd = monthlySavingsVnd * 12L;
        var annualSavingsUsd = (long)Math.Round(annualSavingsVnd / UsdExchangeRateVnd, MidpointRounding.AwayFromZero);

        var peakDemandShavingKw = Math.Max(0.0, run.BaselinePeakKw - run.OptimizedPeakKw);
        var superPeakShavingKw = Math.Max(0.0, run.SuperPeakBaselineMaxKw - run.SuperPeakOptimizedMaxKw);
        var superPeakEnergyShavedPct = run.SuperPeakBaselineKwh > 0.0
            ? Math.Round((run.SuperPeakBaselineKwh - run.SuperPeakOptimizedKwh) / run.SuperPeakBaselineKwh * 100.0, 1, MidpointRounding.AwayFromZero)
            : 0.0;

        var gridShiftedDischargeKwh = Math.Max(0.0, run.DailyBessDischargedKwh - run.SolarStoredInBessKwh * rteFraction);
        var dailyCo2AvoidedKg =
            run.DailySolarConsumedKwh * GridCo2KgPerKwh +
            gridShiftedDischargeKwh * PeakerCo2DeltaKgPerKwh;
        var annualScope2Co2AvoidedTonnes = Math.Round(dailyCo2AvoidedKg * WorkingDaysPerYear / 1000.0, 1, MidpointRounding.AwayFromZero);

        var solarCapexVnd = (long)Math.Round(rooftopSolarKwp * SolarCapexVndPerKwp, MidpointRounding.AwayFromZero);
        var bessCapexVnd = (long)Math.Round(bessCapacityKwh * BessCapexVndPerKwh, MidpointRounding.AwayFromZero);
        var totalCapexVnd = solarCapexVnd + bessCapexVnd;

        var solarOnlyMonthlyVnd = (long)Math.Round(solarOnlyRun.DailyOptimizedCostVnd * WorkingDaysPerMonth, MidpointRounding.AwayFromZero);
        var bessMarginalAnnualSavingsVnd = Math.Max(0L, (solarOnlyMonthlyVnd - monthlyOptimizedCostVnd) * 12L);
        var bessCapexPaybackYears = bessCapexVnd > 0L && bessMarginalAnnualSavingsVnd > 0L
            ? Math.Round((double)bessCapexVnd / bessMarginalAnnualSavingsVnd, 1, MidpointRounding.AwayFromZero)
            : 0.0;
        var totalMicrogridPaybackYears = totalCapexVnd > 0L && annualSavingsVnd > 0L
            ? Math.Round((double)totalCapexVnd / annualSavingsVnd, 1, MidpointRounding.AwayFromZero)
            : 0.0;

        var assetReliability = rawInput.AssetReliability is not null
            ? WeibullMaintenanceEngine.Analyze(rawInput.AssetReliability)
            : null;

        return new Iso50001BessOptimizeResponse(
            FactoryPeakLoadKw: Math.Round(factoryPeakLoadKw, 1, MidpointRounding.AwayFromZero),
            RooftopSolarKwp: Math.Round(rooftopSolarKwp, 1, MidpointRounding.AwayFromZero),
            BessCapacityKwh: Math.Round(bessCapacityKwh, 1, MidpointRounding.AwayFromZero),
            RoundTripEfficiencyPct: Math.Round(roundTripEfficiencyPct, 1, MidpointRounding.AwayFromZero),
            Hourly: run.Hourly,
            DailyLoadKwh: Math.Round(run.DailyLoadKwh, 1, MidpointRounding.AwayFromZero),
            DailySolarGenKwh: Math.Round(run.DailySolarGenKwh, 1, MidpointRounding.AwayFromZero),
            DailySolarConsumedKwh: Math.Round(run.DailySolarConsumedKwh, 1, MidpointRounding.AwayFromZero),
            DailySolarCurtailedKwh: Math.Round(run.DailySolarCurtailedKwh, 1, MidpointRounding.AwayFromZero),
            DailyGridImportKwh: Math.Round(run.DailyGridImportKwh, 1, MidpointRounding.AwayFromZero),
            DailyBessChargedKwh: Math.Round(run.DailyBessChargedKwh, 1, MidpointRounding.AwayFromZero),
            DailyBessDischargedKwh: Math.Round(run.DailyBessDischargedKwh, 1, MidpointRounding.AwayFromZero),
            DailyBessLossesKwh: Math.Round(run.DailyBessLossesKwh, 1, MidpointRounding.AwayFromZero),
            DeltaStoredEnergyKwh: Math.Round(deltaStoredEnergyKwh, 2, MidpointRounding.AwayFromZero),
            EnergyBalanceResidualKwh: Math.Round(energyBalanceResidualKwh, 4, MidpointRounding.AwayFromZero),
            MinSocPct: Math.Round(run.MinSocPct, 1, MidpointRounding.AwayFromZero),
            MaxSocPct: Math.Round(run.MaxSocPct, 1, MidpointRounding.AwayFromZero),
            BaselinePeakDemandKw: Math.Round(run.BaselinePeakKw, 1, MidpointRounding.AwayFromZero),
            OptimizedPeakDemandKw: Math.Round(run.OptimizedPeakKw, 1, MidpointRounding.AwayFromZero),
            PeakDemandShavingKw: Math.Round(peakDemandShavingKw, 1, MidpointRounding.AwayFromZero),
            SuperPeakBaselineKw: Math.Round(run.SuperPeakBaselineMaxKw, 1, MidpointRounding.AwayFromZero),
            SuperPeakOptimizedKw: Math.Round(run.SuperPeakOptimizedMaxKw, 1, MidpointRounding.AwayFromZero),
            SuperPeakShavingKw: Math.Round(superPeakShavingKw, 1, MidpointRounding.AwayFromZero),
            SuperPeakEnergyShavedPct: superPeakEnergyShavedPct,
            MonthlyBaselineCostVnd: monthlyBaselineCostVnd,
            MonthlyOptimizedCostVnd: monthlyOptimizedCostVnd,
            MonthlySavingsVnd: monthlySavingsVnd,
            MonthlySavingsPct: monthlySavingsPct,
            AnnualSavingsVnd: annualSavingsVnd,
            AnnualSavingsUsd: annualSavingsUsd,
            AnnualScope2Co2AvoidedTonnes: annualScope2Co2AvoidedTonnes,
            SolarCapexVnd: solarCapexVnd,
            BessCapexVnd: bessCapexVnd,
            TotalCapexVnd: totalCapexVnd,
            BessCapexPaybackYears: bessCapexPaybackYears,
            TotalMicrogridPaybackYears: totalMicrogridPaybackYears,
            AssetReliability: assetReliability
        );
    }
}
