namespace AeroForge.Domain.Diagnostics;

public sealed record VibrationRulRequest(
    string AssetCode,
    double RmsVelocityMmS,
    double SpindleTempC,
    double BpfiAmplitudeMmS = 0.34,
    double OperatingHours = 1450.0,
    double DowntimeCostPerHrVnd = 48_000_000.0,
    int PlannedEventsPerYear = 6
);

public sealed record SparePartBomLine(
    string Sku,
    string Name,
    int Quantity,
    long UnitCostVnd
);

public sealed record AiWorkOrder(
    string WorkOrderId,
    string Priority,
    string AssetCode,
    string Title,
    string Diagnosis,
    int EstimatedRepairMin,
    long DowntimePreventedVnd,
    long BomTotalVnd,
    IReadOnlyList<SparePartBomLine> SpareParts,
    string RecommendedAction
);

public sealed record MaintenanceRoiSummary(
    double LiveRiskMultiplier,
    double AvoidedDowntimeHoursPerYear,
    long PlannedAnnualCostVnd,
    long ReactiveAnnualCostVnd,
    long AnnualOpexSavingsVnd,
    long AnnualOpexSavingsUsd,
    int RoiPct
);

public sealed record VibrationRulResponse(
    string AssetCode,
    double RmsVelocityMmS,
    string Iso10816Zone,
    string SeverityLevel,
    int RulHours,
    int HealthIndexPct,
    double FailureProbability30dPct,
    int MtbfHours,
    double StressMultiplier,
    IReadOnlyList<AiWorkOrder> WorkOrders,
    MaintenanceRoiSummary RoiEstimate
);

public static class VibrationDiagnosticsEngine
{
    public const double WeibullBetaShape = 2.35;
    public const double NominalEtaHours = 9600.0;
    public const double UsdExchangeRateVnd = 25_400.0;

    /// <summary>
    /// Classifies broadband RMS vibration velocity (mm/s) per ISO 10816-3 Group 2/3 CNC Machinery.
    /// </summary>
    public static string ClassifyIso10816Zone(double rmsVelocityMmS)
    {
        if (rmsVelocityMmS <= 1.8) return "A";
        if (rmsVelocityMmS <= 4.5) return "B";
        if (rmsVelocityMmS <= 11.2) return "C";
        return "D";
    }

    public static VibrationRulResponse AnalyzeVibrationAndRul(VibrationRulRequest req)
    {
        var assetCode = string.IsNullOrWhiteSpace(req.AssetCode) ? "CNC-SPINDLE-02" : req.AssetCode.Trim();
        var rms = Math.Max(0.1, Math.Round(req.RmsVelocityMmS, 2));
        var tempC = Math.Clamp(req.SpindleTempC, 15.0, 180.0);
        var bpfi = Math.Max(0.0, Math.Round(req.BpfiAmplitudeMmS, 2));
        var opHours = Math.Max(0.0, req.OperatingHours);

        var zone = ClassifyIso10816Zone(rms);

        // Palmgren-Miner vibration fatigue + Arrhenius thermal acceleration
        var vibRatio = Math.Max(1.0, rms / 1.45);
        var thermalDelta = Math.Max(0.0, tempC - 60.0);
        var thermalFactor = Math.Pow(2.0, thermalDelta / 22.0);
        var severityBoost =
            (zone == "D" || bpfi >= 6.0 ? 4.8 : 0.0) +
            (tempC >= 95.0 ? 2.4 : 0.0) +
            (zone == "C" ? 1.2 : 0.0);

        var stressMultiplier = Math.Round(Math.Pow(vibRatio, 1.38) * thermalFactor + severityBoost, 2);
        var etaScaleHours = Math.Max(180.0, Math.Round(NominalEtaHours / Math.Max(1.0, stressMultiplier)));

        var nominalMedianLife = etaScaleHours * Math.Pow(Math.Log(2.0), 1.0 / WeibullBetaShape);
        var effectiveConsumed = Math.Min(nominalMedianLife * 0.78, opHours * 0.25);
        var rulHours = (int)Math.Max(14, Math.Round(nominalMedianLife - effectiveConsumed));

        var tNow = Math.Min(etaScaleHours * 0.55, opHours * 0.15);
        var rNow = Math.Exp(-Math.Pow(tNow / etaScaleHours, WeibullBetaShape));
        var rFuture = Math.Exp(-Math.Pow((tNow + 720.0) / etaScaleHours, WeibullBetaShape));
        var condFail30d = rNow > 0 ? Math.Max(0.0, 1.0 - rFuture / rNow) : 1.0;
        var fail30dPct = Math.Min(99.4, Math.Round(condFail30d * 100.0, 1));

        var healthIndex = (int)Math.Clamp(
            Math.Round(100.0 - fail30dPct * 0.72 - Math.Max(0.0, rms - 1.5) * 2.2),
            8,
            99);

        var mtbfHours = (int)Math.Round(etaScaleHours * 0.886);

        var workOrders = new List<AiWorkOrder>();
        var downtimeCostPerHr = Math.Max(5_000_000.0, req.DowntimeCostPerHrVnd);

        if (zone is "C" or "D")
        {
            var isZoneD = zone == "D";
            var spareParts = new List<SparePartBomLine>
            {
                new("SKF-7014-CD-P4A", "Angular Contact Ceramic Spindle Bearing (Paired)", 2, 6_800_000),
                new("LUB-KLUBER-NBU15", "High-Speed Spindle Grease Cartridge (400g)", 1, 1_950_000)
            };
            var bomTotal = spareParts.Sum(p => p.Quantity * p.UnitCostVnd);

            workOrders.Add(new AiWorkOrder(
                isZoneD ? "WO-AF-2026-388" : "WO-AF-2026-312",
                isZoneD ? "P1-CRITICAL" : "P2-HIGH",
                assetCode,
                isZoneD
                    ? $"ISO 10816 Zone D Inner-Race Bearing Spalling (RMS {rms:F2} mm/s, BPFI {bpfi:F2} mm/s)"
                    : $"ISO 10816 Zone C Elevated Broadband Vibration ({rms:F2} mm/s RMS)",
                $"Broadband vibration velocity reached {rms:F2} mm/s (ISO Zone {zone}). Weibull RUL compressed to {rulHours}h with {fail30dPct:F1}% 30-day failure risk.",
                isZoneD ? 95 : 60,
                (long)Math.Round(downtimeCostPerHr * (isZoneD ? 6.0 : 3.5)),
                bomTotal,
                spareParts,
                isZoneD
                    ? "Schedule immediate shift-end spindle cartridge swap, laser-align coupling, and verify <1.2 mm/s RMS post-run."
                    : "Schedule preventive bearing lubrication & shaft laser alignment at next shift changeover and increase FFT sampling to 250Hz."
            ));
        }

        if (tempC >= 95.0)
        {
            var thermalParts = new List<SparePartBomLine>
            {
                new("CHL-VLV-32-PRO", "Proportional Chiller Flow Solenoid Valve", 1, 4_400_000),
                new("FLT-COOL-5UM", "5-Micron Dielectric Coolant Cartridge Filter", 2, 850_000)
            };
            var bomTotal = thermalParts.Sum(p => p.Quantity * p.UnitCostVnd);

            workOrders.Add(new AiWorkOrder(
                "WO-AF-2026-204",
                "P1-CRITICAL",
                assetCode,
                $"Thermal Runaway Alert — Spindle {tempC:F1}°C",
                $"Spindle temperature exceeded 95°C threshold ({tempC:F1}°C). Chiller delta-P valve restriction suspected.",
                45,
                (long)Math.Round(downtimeCostPerHr * 4.0),
                bomTotal,
                thermalParts,
                "Derate spindle RPM by 25%, flush glycol heat exchanger, replace 5um coolant filter, and verify PT100 probe."
            ));
        }

        var severityLevel = zone == "D" || tempC >= 95.0
            ? "critical"
            : zone == "C"
                ? "warning"
                : "nominal";

        // Maintenance ROI calculation linked to live ISO 10816 & Weibull RUL
        var eventsYr = Math.Clamp(req.PlannedEventsPerYear, 1, 24);
        var zoneBoost = zone switch { "D" => 0.42, "C" => 0.24, "B" => 0.10, _ => 0.0 };
        var rulBoost = Math.Clamp(fail30dPct / 220.0, 0.0, 0.45);
        var thermalBoost = tempC > 85.0 ? 0.12 : 0.0;
        var riskMult = Math.Round(1.0 + zoneBoost + rulBoost + thermalBoost, 2);

        const double unplannedHrs = 14.0;
        const double plannedHrs = 1.5;
        const long spareKitVnd = 15_550_000;
        const long reactiveRepairVnd = 165_000_000;

        var avoidedHrs = Math.Round(eventsYr * (unplannedHrs - plannedHrs) * riskMult, 1);
        var plannedCost = (long)Math.Round(eventsYr * (spareKitVnd + plannedHrs * downtimeCostPerHr * 0.15));
        var reactiveCost = (long)Math.Round(eventsYr * riskMult * (unplannedHrs * downtimeCostPerHr + reactiveRepairVnd));
        var annualSavingsVnd = Math.Max(0L, reactiveCost - plannedCost);
        var annualSavingsUsd = (long)Math.Round(annualSavingsVnd / UsdExchangeRateVnd);
        var roiPct = plannedCost > 0 ? (int)Math.Round((double)annualSavingsVnd / (plannedCost + 180_000_000.0) * 100.0) : 0;

        return new VibrationRulResponse(
            assetCode,
            rms,
            zone,
            severityLevel,
            rulHours,
            healthIndex,
            fail30dPct,
            mtbfHours,
            stressMultiplier,
            workOrders,
            new MaintenanceRoiSummary(
                riskMult,
                avoidedHrs,
                plannedCost,
                reactiveCost,
                annualSavingsVnd,
                annualSavingsUsd,
                roiPct
            )
        );
    }
}
