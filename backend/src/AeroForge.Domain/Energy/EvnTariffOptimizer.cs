namespace AeroForge.Domain.Energy;

public sealed record EvnOptimizeRequest(
    double SolarKwp = 450.0,
    double BessKwh = 500.0,
    double ShiftUtilizationPct = 85.0,
    double ActiveFaultPenaltyKw = 0.0
);

public sealed record HourlyDispatchPoint(
    int Hour,
    string TariffTier,
    int TariffVndPerKwh,
    double FactoryLoadKw,
    double SolarGenKw,
    double BessDispatchKw,
    double NetGridKw,
    long BaselineCostVnd,
    long OptimizedCostVnd
);

public sealed record EvnOptimizeResponse(
    IReadOnlyList<HourlyDispatchPoint> Hourly,
    int DailyLoadKwh,
    int DailySolarKwh,
    long MonthlyBaselineVnd,
    long MonthlyOptimizedVnd,
    long MonthlySavingsVnd,
    long AnnualSavingsVnd,
    long AnnualSavingsUsd,
    double SavingsPct,
    double PeakShavingPct,
    double SolarSelfConsumptionPct,
    double AnnualCo2AvoidedTons,
    long CapexVnd,
    double PaybackYears
);

public static class EvnTariffOptimizer
{
    public const int OffPeakVndKwh = 1100;
    public const int NormalVndKwh = 1738;
    public const int PeakVndKwh = 3171;
    public const double VietnamGridCo2KgPerKwh = 0.6766;
    public const long SolarCapexVndPerKwp = 13_800_000;
    public const long BessCapexVndPerKwh = 7_400_000;
    public const double UsdExchangeRateVnd = 25_400.0;

    private static readonly double[] BaseFactoryLoadKw =
    {
        245, 240, 238, 242, 275, 330, 420, 515, 565, 590, 610, 595,
        520, 575, 605, 615, 595, 580, 540, 485, 415, 355, 290, 260
    };

    private static readonly double[] SolarCapacityFactor =
    {
        0.00, 0.00, 0.00, 0.00, 0.00, 0.02, 0.12, 0.31, 0.52, 0.71, 0.84, 0.91,
        0.88, 0.79, 0.65, 0.48, 0.28, 0.10, 0.01, 0.00, 0.00, 0.00, 0.00, 0.00
    };

    public static string GetTariffTierForHour(int hour)
    {
        var h = ((hour % 24) + 24) % 24;
        if (h >= 22 || h < 4) return "off-peak";
        if ((h >= 10 && h < 12) || (h >= 17 && h < 20)) return "peak";
        return "normal";
    }

    public static int GetTariffRateVnd(string tier) => tier switch
    {
        "off-peak" => OffPeakVndKwh,
        "peak" => PeakVndKwh,
        _ => NormalVndKwh
    };

    public static EvnOptimizeResponse Optimize(EvnOptimizeRequest input)
    {
        var solarKwp = Math.Clamp(input.SolarKwp, 0.0, 2000.0);
        var bessKwh = Math.Clamp(input.BessKwh, 0.0, 2400.0);
        var shiftScale = Math.Clamp(input.ShiftUtilizationPct, 40.0, 100.0) / 100.0;
        var faultPenaltyKw = Math.Max(0.0, input.ActiveFaultPenaltyKw);

        var usableBessKwh = bessKwh * 0.85;
        var maxBessPowerKw = bessKwh * 0.5;
        const double roundTripEff = 0.92;
        var storedKwh = usableBessKwh * 0.35;

        var hourly = new List<HourlyDispatchPoint>(24);
        double dailyLoadKwh = 0;
        double dailySolarKwh = 0;
        double dailySolarConsumedKwh = 0;
        double dailyBaselineVnd = 0;
        double dailyOptimizedVnd = 0;
        double peakBaselineKwh = 0;
        double peakOptimizedKwh = 0;

        for (var hour = 0; hour < 24; hour++)
        {
            var tier = GetTariffTierForHour(hour);
            var rate = GetTariffRateVnd(tier);

            var loadKw = Math.Round(BaseFactoryLoadKw[hour] * shiftScale + faultPenaltyKw, 1);
            var solarKw = Math.Round(solarKwp * SolarCapacityFactor[hour], 1);

            double bessDispatchKw = 0;
            var netAfterSolar = loadKw - solarKw;

            if (usableBessKwh > 0)
            {
                if (netAfterSolar < 0)
                {
                    var surplus = -netAfterSolar;
                    var room = Math.Max(0.0, usableBessKwh - storedKwh);
                    var chargeKw = Math.Min(surplus, Math.Min(maxBessPowerKw, room / roundTripEff));
                    storedKwh += chargeKw * roundTripEff;
                    bessDispatchKw = -chargeKw;
                }
                else if (tier == "peak")
                {
                    var dischargeKw = Math.Min(netAfterSolar, Math.Min(maxBessPowerKw, storedKwh));
                    storedKwh -= dischargeKw;
                    bessDispatchKw = dischargeKw;
                }
                else if (tier == "off-peak")
                {
                    var targetSoc = usableBessKwh * 0.92;
                    if (storedKwh < targetSoc)
                    {
                        var needed = (targetSoc - storedKwh) / roundTripEff;
                        var chargeKw = Math.Min(maxBessPowerKw * 0.65, needed);
                        storedKwh += chargeKw * roundTripEff;
                        bessDispatchKw = -chargeKw;
                    }
                }
            }

            var netGridKw = Math.Max(0.0, Math.Round(loadKw - solarKw - bessDispatchKw, 1));
            var baseCost = (long)Math.Round(loadKw * rate);
            var optCost = (long)Math.Round(netGridKw * rate);

            var solarDirect = Math.Min(loadKw, solarKw);
            var solarStored = netAfterSolar < 0 ? Math.Min(-netAfterSolar, -bessDispatchKw) : 0.0;

            dailyLoadKwh += loadKw;
            dailySolarKwh += solarKw;
            dailySolarConsumedKwh += solarDirect + solarStored;
            dailyBaselineVnd += baseCost;
            dailyOptimizedVnd += optCost;

            if (tier == "peak")
            {
                peakBaselineKwh += loadKw;
                peakOptimizedKwh += netGridKw;
            }

            hourly.Add(new HourlyDispatchPoint(
                hour,
                tier,
                rate,
                loadKw,
                solarKw,
                Math.Round(bessDispatchKw, 1),
                netGridKw,
                baseCost,
                optCost
            ));
        }

        const int workingDaysPerMonth = 26;
        var monthlyBase = (long)Math.Round(dailyBaselineVnd * workingDaysPerMonth);
        var monthlyOpt = (long)Math.Round(dailyOptimizedVnd * workingDaysPerMonth);
        var monthlySavings = Math.Max(0L, monthlyBase - monthlyOpt);
        var annualSavings = monthlySavings * 12L;
        var annualSavingsUsd = (long)Math.Round(annualSavings / UsdExchangeRateVnd);

        var savingsPct = monthlyBase > 0 ? Math.Round((double)monthlySavings / monthlyBase * 100.0, 1) : 0.0;
        var peakShavingPct = peakBaselineKwh > 0
            ? Math.Round((peakBaselineKwh - peakOptimizedKwh) / peakBaselineKwh * 100.0, 1)
            : 0.0;
        var selfConsumptionPct = dailySolarKwh > 0
            ? Math.Min(100.0, Math.Round(dailySolarConsumedKwh / dailySolarKwh * 100.0, 1))
            : 0.0;

        var annualCo2Tons = Math.Round(dailySolarConsumedKwh * 312.0 * VietnamGridCo2KgPerKwh / 1000.0, 1);
        var capexVnd = (long)Math.Round(solarKwp * SolarCapexVndPerKwp + bessKwh * BessCapexVndPerKwh);
        var paybackYears = annualSavings > 0 ? Math.Round((double)capexVnd / annualSavings, 1) : 0.0;

        return new EvnOptimizeResponse(
            hourly,
            (int)Math.Round(dailyLoadKwh),
            (int)Math.Round(dailySolarKwh),
            monthlyBase,
            monthlyOpt,
            monthlySavings,
            annualSavings,
            annualSavingsUsd,
            savingsPct,
            peakShavingPct,
            selfConsumptionPct,
            annualCo2Tons,
            capexVnd,
            paybackYears
        );
    }
}
