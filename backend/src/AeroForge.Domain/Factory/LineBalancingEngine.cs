namespace AeroForge.Domain.Factory;

public sealed record LineStationInput(
    string Id,
    string Name,
    double CycleTimeSec,
    int ParallelRobots = 1
);

public sealed record LineBalanceRequest(
    IReadOnlyList<LineStationInput> Stations,
    double ShiftHours = 8.0,
    int TargetDemandUnits = 800,
    long UnitRevenueVnd = 420_000
);

public sealed record LineStationMetrics(
    string Id,
    string Name,
    double RawCycleTimeSec,
    int ParallelRobots,
    double EffectiveCycleTimeSec,
    double UtilizationPct,
    double IdleTimeSec,
    double CapacityUnitsPerHr,
    bool IsBottleneck,
    bool ExceedsTakt
);

public sealed record StationExpansionRecommendation(
    string StationId,
    string StationName,
    string Action,
    int CurrentRobots,
    int RecommendedRobots,
    double ProjectedBottleneckSec,
    double ProjectedEfficiencyPct,
    double ProjectedThroughputGainPct,
    long ProjectedShiftRevenueGainVnd
);

public sealed record LineBalanceResponse(
    double TaktTimeSec,
    bool TaktCompliant,
    double TaktDeltaSec,
    string BottleneckStationId,
    string BottleneckStationName,
    double BottleneckCycleTimeSec,
    double LineBalanceEfficiencyPct,
    double BalanceDelayPct,
    double HourlyThroughputUnits,
    int ShiftCapacityUnits,
    int DemandGapUnits,
    long ShiftRevenueCapacityVnd,
    long ShiftRevenueCapacityUsd,
    IReadOnlyList<LineStationMetrics> Stations,
    StationExpansionRecommendation Recommendation
);

public static class LineBalancingEngine
{
    public const int MaxParallelRobotsPerCell = 3;
    public const double MinCycleTimeSec = 12.0;
    public const double UsdExchangeRateVnd = 25_400.0;

    public static LineBalanceResponse Analyze(LineBalanceRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.Stations is null || request.Stations.Count == 0)
        {
            throw new ArgumentException("At least 1 production station is required.");
        }

        if (!double.IsFinite(request.ShiftHours) || request.ShiftHours <= 0 || request.ShiftHours > 24)
        {
            throw new ArgumentException("ShiftHours must be between 1 and 24.");
        }

        if (request.TargetDemandUnits <= 0)
        {
            throw new ArgumentException("TargetDemandUnits must be greater than 0.");
        }

        var shiftSeconds = request.ShiftHours * 3600.0;
        var unitRevenueVnd = Math.Max(1L, request.UnitRevenueVnd);
        var taktTimeSec = Math.Round(shiftSeconds / request.TargetDemandUnits, 2);

        var normalized = new List<(string Id, string Name, double RawSec, int Robots, double EffSec)>(request.Stations.Count);
        foreach (var st in request.Stations)
        {
            if (!double.IsFinite(st.CycleTimeSec) || st.CycleTimeSec < 1.0 || st.CycleTimeSec > 600.0)
            {
                throw new ArgumentException($"Station '{st.Id}' CycleTimeSec must be between 1 and 600 seconds.");
            }

            if (st.ParallelRobots < 1 || st.ParallelRobots > 10)
            {
                throw new ArgumentException($"Station '{st.Id}' ParallelRobots must be between 1 and 10.");
            }

            var id = string.IsNullOrWhiteSpace(st.Id) ? $"station-{normalized.Count + 1}" : st.Id.Trim();
            var name = string.IsNullOrWhiteSpace(st.Name) ? id : st.Name.Trim();
            var raw = Math.Round(st.CycleTimeSec, 2);
            var eff = raw / st.ParallelRobots;
            normalized.Add((id, name, raw, st.ParallelRobots, eff));
        }

        var bottleneckIdx = 0;
        for (var i = 1; i < normalized.Count; i++)
        {
            if (normalized[i].EffSec > normalized[bottleneckIdx].EffSec)
            {
                bottleneckIdx = i;
            }
        }

        var bottleneck = normalized[bottleneckIdx];
        var sumEff = normalized.Sum(s => s.EffSec);
        var lbePct = Math.Round(sumEff / (normalized.Count * bottleneck.EffSec) * 100.0, 1);
        var delayPct = Math.Round(Math.Max(0.0, 100.0 - lbePct), 1);

        var hourlyUnits = Math.Round(3600.0 / bottleneck.EffSec, 1);
        var shiftUnits = (int)Math.Floor(shiftSeconds / bottleneck.EffSec);
        var demandGap = shiftUnits - request.TargetDemandUnits;
        var shiftRevVnd = shiftUnits * unitRevenueVnd;
        var shiftRevUsd = (long)Math.Round(shiftRevVnd / UsdExchangeRateVnd);
        var taktCompliant = bottleneck.EffSec <= taktTimeSec + 1e-6;
        var taktDelta = Math.Round(bottleneck.EffSec - taktTimeSec, 2);

        var stationMetrics = normalized.Select((s, idx) => new LineStationMetrics(
            s.Id,
            s.Name,
            s.RawSec,
            s.Robots,
            Math.Round(s.EffSec, 2),
            Math.Round(s.EffSec / bottleneck.EffSec * 100.0, 1),
            Math.Round(Math.Max(0.0, bottleneck.EffSec - s.EffSec), 2),
            Math.Round(3600.0 / s.EffSec, 1),
            idx == bottleneckIdx,
            s.EffSec > taktTimeSec + 1e-6)).ToList();

        // Compute Theory-of-Constraints next expansion recommendation
        var canAddRobot = bottleneck.Robots < MaxParallelRobotsPerCell;
        var projectedEffs = normalized.Select((s, idx) =>
        {
            if (idx != bottleneckIdx) return s.EffSec;
            return canAddRobot
                ? s.RawSec / (s.Robots + 1)
                : Math.Max(MinCycleTimeSec, Math.Round(s.RawSec * 0.85)) / s.Robots;
        }).ToList();

        var projectedBottleneck = projectedEffs.Max();
        var projectedSumEff = projectedEffs.Sum();
        var projectedLbe = Math.Round(projectedSumEff / (projectedEffs.Count * projectedBottleneck) * 100.0, 1);
        var projectedGainPct = Math.Max(0.0, Math.Round((bottleneck.EffSec / projectedBottleneck - 1.0) * 100.0, 1));
        var projectedShiftUnits = (int)Math.Floor(shiftSeconds / projectedBottleneck);
        var projectedRevGainVnd = Math.Max(0L, projectedShiftUnits * unitRevenueVnd - shiftRevVnd);

        var recommendation = new StationExpansionRecommendation(
            bottleneck.Id,
            bottleneck.Name,
            canAddRobot ? "ADD_PARALLEL_ROBOT" : "KAIZEN_CYCLE_REDUCTION",
            bottleneck.Robots,
            canAddRobot ? bottleneck.Robots + 1 : bottleneck.Robots,
            Math.Round(projectedBottleneck, 2),
            projectedLbe,
            projectedGainPct,
            projectedRevGainVnd);

        return new LineBalanceResponse(
            taktTimeSec,
            taktCompliant,
            taktDelta,
            bottleneck.Id,
            bottleneck.Name,
            Math.Round(bottleneck.EffSec, 2),
            lbePct,
            delayPct,
            hourlyUnits,
            shiftUnits,
            demandGap,
            shiftRevVnd,
            shiftRevUsd,
            stationMetrics,
            recommendation);
    }
}
