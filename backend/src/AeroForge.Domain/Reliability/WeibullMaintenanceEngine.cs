namespace AeroForge.Domain.Reliability;

public sealed record WeibullMaintenanceRequest(
    string AssetId = "cnc-spindle-bearing",
    double OperatingHours = 3200.0,
    double BetaShape = 2.6,
    double EtaScaleHours = 9000.0,
    double MttrHours = 8.0,
    double UnplannedDowntimeCostPerHrUsd = 1850.0,
    double PlannedPmCostUsd = 1800.0,
    double AnnualOperatingHours = 6240.0,
    double UsdExchangeRateVnd = 25400.0
);

public sealed record WeibullDualCurvePoint(
    int Hours,
    double SurvivalPct,
    double HazardRatePer1000Hrs,
    double ExpectedCostPerHrUsd
);

public sealed record WeibullMaintenanceResponse(
    string AssetId,
    int OperatingHours,
    double BetaShape,
    int EtaScaleHours,
    double MttrHours,
    long UnplannedFailureCostUsd,
    long PlannedPmCostUsd,
    double ReliabilityPct,
    double CumulativeFailurePct,
    double HazardRatePerHr,
    double HazardRatePer1000Hrs,
    int MtbfHours,
    int MedianRulHours,
    int OptimalPmIntervalHours,
    int HoursUntilOptimalPm,
    double OptimalCostPerHrUsd,
    double ReactiveCostPerHrUsd,
    double CurrentAgeCostPerHrUsd,
    bool PmOptimizationBeneficial,
    string PmActionStatus,
    double AvoidedDowntimeHoursPerYear,
    long AnnualAvoidedDowntimeSavingsUsd,
    long AnnualAvoidedDowntimeSavingsVnd,
    IReadOnlyList<WeibullDualCurvePoint> Curve
);

public interface IWeibullReliabilityService
{
    WeibullMaintenanceResponse Analyze(WeibullMaintenanceRequest request);
}

public sealed class WeibullReliabilityService : IWeibullReliabilityService
{
    public WeibullMaintenanceResponse Analyze(WeibullMaintenanceRequest request) =>
        WeibullMaintenanceEngine.Analyze(request);
}

public static class WeibullMaintenanceEngine
{
    public const double DefaultAnnualOperatingHours = 6_240.0;
    public const double DefaultUsdExchangeRateVnd = 25_400.0;

    private static readonly double[] LanczosCoeffs =
    [
        0.99999999999980993,
        676.5203681218851,
        -1259.1392167224028,
        771.32342877765313,
        -176.61502916214059,
        12.507343278686905,
        -0.13857109526572012,
        9.9843695780195716e-6,
        1.5056327351493116e-7
    ];

    public static double GammaLanczos(double z)
    {
        if (z < 0.5)
        {
            return Math.PI / (Math.Sin(Math.PI * z) * GammaLanczos(1.0 - z));
        }

        var shifted = z - 1.0;
        var x = LanczosCoeffs[0];
        for (var i = 1; i < LanczosCoeffs.Length; i++)
        {
            x += LanczosCoeffs[i] / (shifted + i);
        }

        var t = shifted + 7.5;
        return Math.Sqrt(2.0 * Math.PI) * Math.Pow(t, shifted + 0.5) * Math.Exp(-t) * x;
    }

    public static double WeibullReliability(double tHours, double etaHours, double beta)
    {
        if (tHours <= 0.0) return 1.0;
        if (etaHours <= 0.0 || beta <= 0.0) return 0.0;
        return Math.Exp(-Math.Pow(tHours / etaHours, beta));
    }

    public static double WeibullHazardRate(double tHours, double etaHours, double beta)
    {
        if (etaHours <= 0.0 || beta <= 0.0 || tHours < 0.0) return 0.0;
        if (tHours == 0.0)
        {
            if (Math.Abs(beta - 1.0) < 1e-9) return 1.0 / etaHours;
            return beta > 1.0 ? 0.0 : double.PositiveInfinity;
        }

        return (beta / etaHours) * Math.Pow(tHours / etaHours, beta - 1.0);
    }

    public static double WeibullMtbfHours(double etaHours, double beta)
    {
        if (etaHours <= 0.0 || beta <= 0.0) return 0.0;
        return etaHours * GammaLanczos(1.0 + 1.0 / beta);
    }

    public static double WeibullConditionalMedianRul(double operatingHours, double etaHours, double beta)
    {
        var t0 = Math.Max(0.0, operatingHours);
        if (etaHours <= 0.0 || beta <= 0.0) return 0.0;
        var scaled = Math.Pow(t0 / etaHours, beta) + Math.Log(2.0);
        return Math.Max(0.0, etaHours * Math.Pow(scaled, 1.0 / beta) - t0);
    }

    public static double IntegrateWeibullSurvival(double upperHours, double etaHours, double beta, int intervals = 64)
    {
        if (upperHours <= 0.0 || etaHours <= 0.0 || beta <= 0.0) return 0.0;
        var n = intervals % 2 == 0 ? intervals : intervals + 1;
        var h = upperHours / n;
        var sum = WeibullReliability(0.0, etaHours, beta) + WeibullReliability(upperHours, etaHours, beta);
        for (var i = 1; i < n; i++)
        {
            var u = i * h;
            sum += (i % 2 == 1 ? 4.0 : 2.0) * WeibullReliability(u, etaHours, beta);
        }

        return (h / 3.0) * sum;
    }

    public static double ExpectedAgeReplacementCostPerHr(
        double intervalHours,
        double etaHours,
        double beta,
        double plannedPmCostUsd,
        double unplannedFailureCostUsd)
    {
        if (intervalHours <= 0.0) return double.PositiveInfinity;
        var r = WeibullReliability(intervalHours, etaHours, beta);
        var expectedCycleCost = plannedPmCostUsd * r + unplannedFailureCostUsd * (1.0 - r);
        var expectedCycleLife = IntegrateWeibullSurvival(intervalHours, etaHours, beta, 64);
        if (expectedCycleLife <= 1e-9) return double.PositiveInfinity;
        return expectedCycleCost / expectedCycleLife;
    }

    public static WeibullMaintenanceResponse Analyze(WeibullMaintenanceRequest rawInput)
    {
        var operatingHours = Math.Clamp(rawInput.OperatingHours, 0.0, 50_000.0);
        var beta = Math.Clamp(rawInput.BetaShape, 1.0, 4.0);
        var eta = Math.Clamp(rawInput.EtaScaleHours, 500.0, 50_000.0);
        var mttrHours = Math.Clamp(rawInput.MttrHours, 0.5, 72.0);
        var downtimeCostPerHr = Math.Clamp(rawInput.UnplannedDowntimeCostPerHrUsd, 100.0, 25_000.0);
        var plannedPmCostUsd = Math.Clamp(rawInput.PlannedPmCostUsd, 100.0, 50_000.0);
        var annualOpsHours = rawInput.AnnualOperatingHours > 0 ? rawInput.AnnualOperatingHours : DefaultAnnualOperatingHours;
        var fxVnd = rawInput.UsdExchangeRateVnd > 0 ? rawInput.UsdExchangeRateVnd : DefaultUsdExchangeRateVnd;

        var unplannedFailureCostUsd = (long)Math.Round(downtimeCostPerHr * mttrHours + plannedPmCostUsd * 1.65, MidpointRounding.AwayFromZero);

        var rNow = WeibullReliability(operatingHours, eta, beta);
        var hNow = WeibullHazardRate(operatingHours, eta, beta);
        var mtbfHours = WeibullMtbfHours(eta, beta);
        var medianRulHours = WeibullConditionalMedianRul(operatingHours, eta, beta);
        var reactiveCostPerHrUsd = unplannedFailureCostUsd / mtbfHours;

        var pmOptimizationBeneficial = false;
        var optimalPmIntervalHours = mtbfHours;
        var optimalCostPerHrUsd = reactiveCostPerHrUsd;

        if (beta > 1.005 && unplannedFailureCostUsd > plannedPmCostUsd)
        {
            const int gridSteps = 200;
            var tMin = eta * 0.02;
            var tMax = eta * 4.5;
            var logMin = Math.Log(tMin);
            var logMax = Math.Log(tMax);

            var bestIdx = 0;
            var bestCost = double.PositiveInfinity;
            var gridT = new double[gridSteps + 1];

            for (var i = 0; i <= gridSteps; i++)
            {
                var t = Math.Exp(logMin + (double)i / gridSteps * (logMax - logMin));
                gridT[i] = t;
                var cost = ExpectedAgeReplacementCostPerHr(t, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);
                if (cost < bestCost)
                {
                    bestCost = cost;
                    bestIdx = i;
                }
            }

            var lo = gridT[Math.Max(0, bestIdx - 1)];
            var hi = gridT[Math.Min(gridSteps, bestIdx + 1)];
            var invPhi = (Math.Sqrt(5.0) - 1.0) / 2.0;

            var c = hi - invPhi * (hi - lo);
            var d = lo + invPhi * (hi - lo);
            var fc = ExpectedAgeReplacementCostPerHr(c, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);
            var fd = ExpectedAgeReplacementCostPerHr(d, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);

            for (var iter = 0; iter < 42; iter++)
            {
                if (fc < fd)
                {
                    hi = d;
                    d = c;
                    fd = fc;
                    c = hi - invPhi * (hi - lo);
                    fc = ExpectedAgeReplacementCostPerHr(c, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);
                }
                else
                {
                    lo = c;
                    c = d;
                    fc = fd;
                    d = lo + invPhi * (hi - lo);
                    fd = ExpectedAgeReplacementCostPerHr(d, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);
                }
            }

            var refinedT = (lo + hi) / 2.0;
            var refinedCost = ExpectedAgeReplacementCostPerHr(refinedT, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);
            if (refinedCost < reactiveCostPerHrUsd - 1e-6)
            {
                pmOptimizationBeneficial = true;
                optimalPmIntervalHours = refinedT;
                optimalCostPerHrUsd = refinedCost;
            }
        }

        var currentAgeCostPerHrUsd = operatingHours > 0.0
            ? ExpectedAgeReplacementCostPerHr(operatingHours, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd)
            : reactiveCostPerHrUsd;

        var hourlySavingsUsd = Math.Max(0.0, reactiveCostPerHrUsd - optimalCostPerHrUsd);
        var annualAvoidedDowntimeSavingsUsd = (long)Math.Round(hourlySavingsUsd * annualOpsHours, MidpointRounding.AwayFromZero);
        var annualAvoidedDowntimeSavingsVnd = (long)Math.Round(annualAvoidedDowntimeSavingsUsd * fxVnd, MidpointRounding.AwayFromZero);

        var avoidedDowntimeHoursPerYear = 0.0;
        if (pmOptimizationBeneficial)
        {
            var reactiveDowntimeHrsYr = (annualOpsHours / mtbfHours) * mttrHours;
            var optCycleLife = IntegrateWeibullSurvival(optimalPmIntervalHours, eta, beta, 64);
            var failProbAtOpt = 1.0 - WeibullReliability(optimalPmIntervalHours, eta, beta);
            var optUnplannedDowntimeHrsYr = optCycleLife > 0.0
                ? (annualOpsHours / optCycleLife) * failProbAtOpt * mttrHours
                : reactiveDowntimeHrsYr;
            avoidedDowntimeHoursPerYear = Math.Max(0.0, reactiveDowntimeHrsYr - optUnplannedDowntimeHrsYr);
        }

        var hoursUntilOptimalPm = optimalPmIntervalHours - operatingHours;
        var pmActionStatus = operatingHours >= optimalPmIntervalHours
            ? "OVERDUE_PM"
            : operatingHours >= optimalPmIntervalHours * 0.85
                ? "SCHEDULE_WINDOW"
                : "NOMINAL";

        var chartMaxHours = Math.Max(
            Math.Max(eta * 1.45, operatingHours * 1.25),
            pmOptimizationBeneficial ? optimalPmIntervalHours * 1.65 : eta * 1.45);
        const int curveSteps = 60;
        var curve = new List<WeibullDualCurvePoint>(curveSteps + 1);
        var costDisplayCap = reactiveCostPerHrUsd * 3.5;

        for (var i = 0; i <= curveSteps; i++)
        {
            var t = (double)i / curveSteps * chartMaxHours;
            var survPct = WeibullReliability(t, eta, beta) * 100.0;
            var haz1000 = WeibullHazardRate(t, eta, beta) * 1000.0;
            var rawCost = t < chartMaxHours * 0.03
                ? costDisplayCap
                : ExpectedAgeReplacementCostPerHr(t, eta, beta, plannedPmCostUsd, unplannedFailureCostUsd);

            curve.Add(new WeibullDualCurvePoint(
                (int)Math.Round(t, MidpointRounding.AwayFromZero),
                Math.Round(survPct, 2, MidpointRounding.AwayFromZero),
                Math.Round(haz1000, 4, MidpointRounding.AwayFromZero),
                Math.Round(Math.Min(costDisplayCap, rawCost), 3, MidpointRounding.AwayFromZero)
            ));
        }

        return new WeibullMaintenanceResponse(
            AssetId: string.IsNullOrWhiteSpace(rawInput.AssetId) ? "cnc-spindle-bearing" : rawInput.AssetId.Trim(),
            OperatingHours: (int)Math.Round(operatingHours, MidpointRounding.AwayFromZero),
            BetaShape: Math.Round(beta, 2, MidpointRounding.AwayFromZero),
            EtaScaleHours: (int)Math.Round(eta, MidpointRounding.AwayFromZero),
            MttrHours: Math.Round(mttrHours, 1, MidpointRounding.AwayFromZero),
            UnplannedFailureCostUsd: unplannedFailureCostUsd,
            PlannedPmCostUsd: (long)Math.Round(plannedPmCostUsd, MidpointRounding.AwayFromZero),
            ReliabilityPct: Math.Round(rNow * 100.0, 2, MidpointRounding.AwayFromZero),
            CumulativeFailurePct: Math.Round((1.0 - rNow) * 100.0, 2, MidpointRounding.AwayFromZero),
            HazardRatePerHr: Math.Round(hNow, 8, MidpointRounding.AwayFromZero),
            HazardRatePer1000Hrs: Math.Round(hNow * 1000.0, 3, MidpointRounding.AwayFromZero),
            MtbfHours: (int)Math.Round(mtbfHours, MidpointRounding.AwayFromZero),
            MedianRulHours: (int)Math.Round(medianRulHours, MidpointRounding.AwayFromZero),
            OptimalPmIntervalHours: (int)Math.Round(optimalPmIntervalHours, MidpointRounding.AwayFromZero),
            HoursUntilOptimalPm: (int)Math.Round(hoursUntilOptimalPm, MidpointRounding.AwayFromZero),
            OptimalCostPerHrUsd: Math.Round(optimalCostPerHrUsd, 3, MidpointRounding.AwayFromZero),
            ReactiveCostPerHrUsd: Math.Round(reactiveCostPerHrUsd, 3, MidpointRounding.AwayFromZero),
            CurrentAgeCostPerHrUsd: Math.Round(currentAgeCostPerHrUsd, 3, MidpointRounding.AwayFromZero),
            PmOptimizationBeneficial: pmOptimizationBeneficial,
            PmActionStatus: pmActionStatus,
            AvoidedDowntimeHoursPerYear: Math.Round(avoidedDowntimeHoursPerYear, 1, MidpointRounding.AwayFromZero),
            AnnualAvoidedDowntimeSavingsUsd: annualAvoidedDowntimeSavingsUsd,
            AnnualAvoidedDowntimeSavingsVnd: annualAvoidedDowntimeSavingsVnd,
            Curve: curve
        );
    }
}
