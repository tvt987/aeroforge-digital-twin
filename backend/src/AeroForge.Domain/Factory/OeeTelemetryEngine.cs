namespace AeroForge.Domain.Factory;

public sealed record ActiveFaultFlags(
    bool SpindleOverheat = false,
    bool BearingCrack = false,
    bool ConveyorJam = false,
    bool GridSag = false
);

public sealed record OeeTelemetryRequest(
    ActiveFaultFlags Faults,
    int LiveQaPassed = 412,
    int LiveQaRejected = 4
);

public sealed record OeeTelemetryResponse(
    double AvailabilityPct,
    double PerformancePct,
    double QualityPct,
    double OeePct,
    double OeeExactPct,
    double CycleTimeSec,
    int ThroughputUnitsPerHr,
    int PassedParts,
    int RejectedParts,
    double YieldPct,
    double SpindleTempC,
    double BearingTempC,
    double AmbientTempC,
    int MotorLoadPct,
    double GridVoltageV,
    double GridThdPct,
    double ConveyorSpeedMps,
    int ActiveFaultCount,
    string StatusLevel
);

/// <summary>
/// Deterministic OEE (Availability x Performance x Quality) and SCADA telemetry calculator
/// matching the TypeScript Digital Twin engine 1:1 for cross-language golden-vector parity.
/// </summary>
public static class OeeTelemetryEngine
{
    public static OeeTelemetryResponse Compute(
        ActiveFaultFlags faults,
        int liveQaPassed = 412,
        int liveQaRejected = 4)
    {
        var availability = 97.4;
        var performance = 95.8;
        var quality = 99.1;
        var cycleTimeSec = 18.4;
        var spindleTempC = 58.2;
        var bearingTempC = 49.5;
        var motorLoadPct = 68.0;
        var gridVoltageV = 399.4;
        var gridThdPct = 2.1;
        var conveyorSpeedMps = 0.85;

        if (faults.SpindleOverheat)
        {
            spindleTempC += 54.0;
            bearingTempC += 19.5;
            performance -= 14.2;
            quality -= 4.8;
            motorLoadPct += 16.0;
            cycleTimeSec += 3.2;
        }

        if (faults.BearingCrack)
        {
            bearingTempC += 28.4;
            spindleTempC += 11.2;
            availability -= 8.5;
            performance -= 11.6;
            quality -= 6.4;
            motorLoadPct += 11.0;
            cycleTimeSec += 2.4;
        }

        if (faults.ConveyorJam)
        {
            availability -= 34.0;
            performance -= 22.5;
            quality -= 9.2;
            conveyorSpeedMps = 0.0;
            cycleTimeSec += 12.0;
        }

        if (faults.GridSag)
        {
            gridVoltageV = 342.0;
            gridThdPct = 9.4;
            availability -= 6.4;
            performance -= 18.0;
            motorLoadPct += 14.0;
            conveyorSpeedMps = Math.Max(0.0, conveyorSpeedMps * 0.62);
            cycleTimeSec += 4.1;
        }

        var passed = Math.Max(0, liveQaPassed);
        var rejected = Math.Max(0, liveQaRejected);
        var totalInspected = Math.Max(1, passed + rejected);
        var measuredYieldPct = (double)passed / totalInspected * 100.0;
        quality = Math.Min(99.8, Math.Max(58.0, quality * 0.65 + measuredYieldPct * 0.35));

        availability = Math.Min(99.5, Math.Max(20.0, Math.Round(availability, 1, MidpointRounding.AwayFromZero)));
        performance = Math.Min(99.5, Math.Max(25.0, Math.Round(performance, 1, MidpointRounding.AwayFromZero)));
        quality = Math.Min(99.8, Math.Max(50.0, Math.Round(quality, 1, MidpointRounding.AwayFromZero)));

        var oeeExactPct = (availability * performance * quality) / 10_000.0;
        var oeePct = Math.Round(oeeExactPct, 1, MidpointRounding.AwayFromZero);

        var throughputUnitsPerHr = conveyorSpeedMps == 0.0
            ? 0
            : (int)Math.Round((3600.0 / cycleTimeSec) * (availability / 100.0), MidpointRounding.AwayFromZero);

        var activeFaultCount =
            (faults.SpindleOverheat ? 1 : 0) +
            (faults.BearingCrack ? 1 : 0) +
            (faults.ConveyorJam ? 1 : 0) +
            (faults.GridSag ? 1 : 0);

        var statusLevel = faults.BearingCrack || faults.SpindleOverheat || faults.ConveyorJam
            ? "critical"
            : faults.GridSag
                ? "warning"
                : "nominal";

        return new OeeTelemetryResponse(
            AvailabilityPct: availability,
            PerformancePct: performance,
            QualityPct: quality,
            OeePct: oeePct,
            OeeExactPct: Math.Round(oeeExactPct, 6, MidpointRounding.AwayFromZero),
            CycleTimeSec: Math.Round(cycleTimeSec, 1, MidpointRounding.AwayFromZero),
            ThroughputUnitsPerHr: throughputUnitsPerHr,
            PassedParts: passed,
            RejectedParts: rejected,
            YieldPct: Math.Round(measuredYieldPct, 1, MidpointRounding.AwayFromZero),
            SpindleTempC: Math.Round(spindleTempC, 1, MidpointRounding.AwayFromZero),
            BearingTempC: Math.Round(bearingTempC, 1, MidpointRounding.AwayFromZero),
            AmbientTempC: 27.4,
            MotorLoadPct: Math.Min(100, (int)Math.Round(motorLoadPct, MidpointRounding.AwayFromZero)),
            GridVoltageV: Math.Round(gridVoltageV, 1, MidpointRounding.AwayFromZero),
            GridThdPct: Math.Round(gridThdPct, 1, MidpointRounding.AwayFromZero),
            ConveyorSpeedMps: Math.Round(conveyorSpeedMps, 2, MidpointRounding.AwayFromZero),
            ActiveFaultCount: activeFaultCount,
            StatusLevel: statusLevel
        );
    }
}
