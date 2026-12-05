using System.Text.Json;
using System.Text.Json.Serialization;
using AeroForge.Domain.Diagnostics;
using AeroForge.Domain.Energy;
using AeroForge.Domain.Factory;
using AeroForge.Domain.Quality;
using AeroForge.Domain.Reliability;
using AeroForge.Domain.Sequencer;

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.SerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
});

builder.Services.AddProblemDetails();
builder.Services.AddSingleton<IIso50001BessOptimizerService, Iso50001BessOptimizerService>();
builder.Services.AddSingleton<IWeibullReliabilityService, WeibullReliabilityService>();
builder.Services.AddCors(options =>
{
    options.AddPolicy("AeroForgeClient", policy =>
        policy
            .AllowAnyOrigin()
            .AllowAnyMethod()
            .AllowAnyHeader());
});

var app = builder.Build();

app.UseExceptionHandler();
app.UseCors("AeroForgeClient");

app.MapGet("/health", () => Results.Ok(new
{
    status = "healthy",
    service = "AeroForge.Api",
    version = "4.0.0",
    runtime = $".NET {Environment.Version.Major}.{Environment.Version.Minor}",
    protocol = "OPC-UA / REST SCADA v1",
    timestampUtc = DateTimeOffset.UtcNow
}))
.WithName("GetHealth")
.Produces(StatusCodes.Status200OK);

var v1 = app.MapGroup("/api/v1");

v1.MapPost("/robot/validate-program", (ValidateProgramRequest? request) =>
{
    if (request is null)
    {
        return Results.Problem(
            title: "Invalid request payload",
            detail: "Provide either a non-empty waypoints array or rawGCodeScript.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (request.PayloadKg < 0 || request.PayloadKg > 60)
    {
        return Results.Problem(
            title: "Payload out of KR-60 specification",
            detail: "PayloadKg must be between 0 and 60 kg.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    IReadOnlyList<GCodeWaypointRequest> waypoints;
    if (request.Waypoints is { Count: > 0 })
    {
        waypoints = request.Waypoints;
    }
    else if (!string.IsNullOrWhiteSpace(request.RawGCodeScript))
    {
        waypoints = GCodeProgramValidator.ParseRawGCodeScript(request.RawGCodeScript);
        if (waypoints.Count == 0)
        {
            return Results.Problem(
                title: "No executable CNC blocks found",
                detail: "RawGCodeScript did not contain any valid G00, G01, G04, M03, or M05 instructions.",
                statusCode: StatusCodes.Status400BadRequest);
        }
    }
    else
    {
        return Results.Problem(
            title: "Empty CNC program",
            detail: "Either waypoints[] or rawGCodeScript must be provided.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    var result = GCodeProgramValidator.ValidateProgram(waypoints, request.PayloadKg);
    return Results.Ok(result);
})
.WithName("ValidateRobotProgram")
.Produces<ValidateProgramResponse>(StatusCodes.Status200OK)
.ProducesProblem(StatusCodes.Status400BadRequest);

v1.MapPost("/diagnostics/vibration-rul", (VibrationRulRequest? request) =>
{
    if (request is null)
    {
        return Results.Problem(
            title: "Invalid diagnostics payload",
            detail: "VibrationRulRequest body is required.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.RmsVelocityMmS) || request.RmsVelocityMmS < 0 || request.RmsVelocityMmS > 120)
    {
        return Results.Problem(
            title: "Invalid RMS vibration velocity",
            detail: "RmsVelocityMmS must be between 0 and 120 mm/s.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.SpindleTempC) || request.SpindleTempC < 0 || request.SpindleTempC > 220)
    {
        return Results.Problem(
            title: "Invalid spindle temperature",
            detail: "SpindleTempC must be between 0 and 220 °C.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    var response = VibrationDiagnosticsEngine.AnalyzeVibrationAndRul(request);
    return Results.Ok(response);
})
.WithName("AnalyzeVibrationRul")
.Produces<VibrationRulResponse>(StatusCodes.Status200OK)
.ProducesProblem(StatusCodes.Status400BadRequest);

v1.MapPost("/energy/evn-optimize", (EvnOptimizeRequest? request) =>
{
    if (request is null)
    {
        return Results.Problem(
            title: "Invalid EVN optimization payload",
            detail: "EvnOptimizeRequest body is required.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (request.SolarKwp < 0 || request.SolarKwp > 2000)
    {
        return Results.Problem(
            title: "Solar capacity out of range",
            detail: "SolarKwp must be between 0 and 2,000 kWp.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (request.BessKwh < 0 || request.BessKwh > 2400)
    {
        return Results.Problem(
            title: "BESS capacity out of range",
            detail: "BessKwh must be between 0 and 2,400 kWh.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (request.ShiftUtilizationPct < 40 || request.ShiftUtilizationPct > 100)
    {
        return Results.Problem(
            title: "Shift utilization out of range",
            detail: "ShiftUtilizationPct must be between 40 and 100%.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    var response = EvnTariffOptimizer.Optimize(request);
    return Results.Ok(response);
})
.WithName("OptimizeEvnEnergy")
.Produces<EvnOptimizeResponse>(StatusCodes.Status200OK)
.ProducesProblem(StatusCodes.Status400BadRequest);

v1.MapPost("/quality/spc-analyze", (SpcAnalyzeRequest? request) =>
{
    if (request is null)
    {
        return Results.Problem(
            title: "Invalid SPC analysis payload",
            detail: "SpcAnalyzeRequest body is required.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.TargetMm) || !double.IsFinite(request.ToleranceMm) || request.ToleranceMm <= 0)
    {
        return Results.Problem(
            title: "Invalid tolerance specification",
            detail: "TargetMm must be finite and ToleranceMm must be strictly positive.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (request.Batches is null || request.Batches.Count < 2)
    {
        return Results.Problem(
            title: "Insufficient production batches",
            detail: "At least 2 production batches are required for X-Bar & R control chart computation.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    var subgroupSize = request.Batches[0].Samples?.Count ?? 0;
    if (!SpcQualityEngine.IsSupportedSubgroupSize(subgroupSize))
    {
        return Results.Problem(
            title: "Unsupported subgroup size",
            detail: $"Subgroup size n={subgroupSize} is outside supported AIAG table bounds (2..10).",
            statusCode: StatusCodes.Status400BadRequest);
    }

    foreach (var batch in request.Batches)
    {
        if (batch.Samples is null || batch.Samples.Count != subgroupSize || batch.Samples.Any(s => !double.IsFinite(s)))
        {
            return Results.Problem(
                title: "Malformed subgroup batch",
                detail: $"Batch {batch.BatchNumber} must contain exactly {subgroupSize} finite measurement samples.",
                statusCode: StatusCodes.Status400BadRequest);
        }
    }

    var response = SpcQualityEngine.Analyze(request);
    return Results.Ok(response);
})
.WithName("AnalyzeSpcQuality")
.Produces<SpcAnalyzeResponse>(StatusCodes.Status200OK)
.ProducesProblem(StatusCodes.Status400BadRequest);

v1.MapPost("/factory/line-balance", (LineBalanceRequest? request) =>
{
    if (request is null)
    {
        return Results.Problem(
            title: "Invalid line balancing payload",
            detail: "LineBalanceRequest body is required.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (request.Stations is null || request.Stations.Count == 0)
    {
        return Results.Problem(
            title: "Empty production line",
            detail: "At least 1 production station must be provided.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.ShiftHours) || request.ShiftHours < 1 || request.ShiftHours > 24)
    {
        return Results.Problem(
            title: "Shift hours out of range",
            detail: "ShiftHours must be between 1 and 24 hours.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (request.TargetDemandUnits <= 0)
    {
        return Results.Problem(
            title: "Invalid shift demand target",
            detail: "TargetDemandUnits must be strictly positive.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    foreach (var st in request.Stations)
    {
        if (!double.IsFinite(st.CycleTimeSec) || st.CycleTimeSec < 1 || st.CycleTimeSec > 600)
        {
            return Results.Problem(
                title: "Station cycle time out of range",
                detail: $"Station '{st.Id}' CycleTimeSec must be between 1 and 600 seconds.",
                statusCode: StatusCodes.Status400BadRequest);
        }

        if (st.ParallelRobots < 1 || st.ParallelRobots > 10)
        {
            return Results.Problem(
                title: "Parallel robot count out of range",
                detail: $"Station '{st.Id}' ParallelRobots must be between 1 and 10.",
                statusCode: StatusCodes.Status400BadRequest);
        }
    }

    var response = LineBalancingEngine.Analyze(request);
    return Results.Ok(response);
})
.WithName("AnalyzeFactoryLineBalance")
.Produces<LineBalanceResponse>(StatusCodes.Status200OK)
.ProducesProblem(StatusCodes.Status400BadRequest);

v1.MapPost("/factory/oee-telemetry", (OeeTelemetryRequest? request) =>
{
    if (request is null)
    {
        return Results.Problem(
            title: "Invalid OEE telemetry payload",
            detail: "OeeTelemetryRequest body is required.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (request.LiveQaPassed < 0 || request.LiveQaRejected < 0)
    {
        return Results.Problem(
            title: "Invalid QA counters",
            detail: "LiveQaPassed and LiveQaRejected must be non-negative.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    var response = OeeTelemetryEngine.Compute(request.Faults ?? new ActiveFaultFlags(), request.LiveQaPassed, request.LiveQaRejected);
    return Results.Ok(response);
})
.WithName("ComputeFactoryOeeTelemetry")
.Produces<OeeTelemetryResponse>(StatusCodes.Status200OK)
.ProducesProblem(StatusCodes.Status400BadRequest);

static IResult? ValidateWeibullRequest(WeibullMaintenanceRequest request)
{
    if (!double.IsFinite(request.OperatingHours) || request.OperatingHours < 0 || request.OperatingHours > 50_000)
    {
        return Results.Problem(
            title: "Operating hours out of range",
            detail: "OperatingHours must be between 0 and 50,000 hours.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.BetaShape) || request.BetaShape < 1.0 || request.BetaShape > 4.0)
    {
        return Results.Problem(
            title: "Weibull shape parameter out of range",
            detail: "BetaShape must be between 1.0 and 4.0.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.EtaScaleHours) || request.EtaScaleHours < 500 || request.EtaScaleHours > 50_000)
    {
        return Results.Problem(
            title: "Characteristic life eta out of range",
            detail: "EtaScaleHours must be between 500 and 50,000 hours.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.MttrHours) || request.MttrHours < 0.5 || request.MttrHours > 72)
    {
        return Results.Problem(
            title: "MTTR out of range",
            detail: "MttrHours must be between 0.5 and 72 hours.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.UnplannedDowntimeCostPerHrUsd) || request.UnplannedDowntimeCostPerHrUsd < 100 || request.UnplannedDowntimeCostPerHrUsd > 25_000)
    {
        return Results.Problem(
            title: "Unplanned downtime cost out of range",
            detail: "UnplannedDowntimeCostPerHrUsd must be between $100 and $25,000/hr.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.PlannedPmCostUsd) || request.PlannedPmCostUsd < 100 || request.PlannedPmCostUsd > 50_000)
    {
        return Results.Problem(
            title: "Planned PM cost out of range",
            detail: "PlannedPmCostUsd must be between $100 and $50,000.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    return null;
}

v1.MapPost("/energy/bess-optimize", (Iso50001BessOptimizeRequest? request, IIso50001BessOptimizerService optimizer) =>
{
    if (request is null)
    {
        return Results.Problem(
            title: "Invalid ISO 50001 BESS optimization payload",
            detail: "Iso50001BessOptimizeRequest body is required.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.FactoryPeakLoadKw) || request.FactoryPeakLoadKw < 200 || request.FactoryPeakLoadKw > 2_000)
    {
        return Results.Problem(
            title: "Factory peak load out of range",
            detail: "FactoryPeakLoadKw must be between 200 and 2,000 kW.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.RooftopSolarKwp) || request.RooftopSolarKwp < 0 || request.RooftopSolarKwp > 1_000)
    {
        return Results.Problem(
            title: "Rooftop solar capacity out of range",
            detail: "RooftopSolarKwp must be between 0 and 1,000 kWp.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.BessCapacityKwh) || request.BessCapacityKwh < 0 || request.BessCapacityKwh > 2_000)
    {
        return Results.Problem(
            title: "BESS storage capacity out of range",
            detail: "BessCapacityKwh must be between 0 and 2,000 kWh.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (!double.IsFinite(request.RoundTripEfficiencyPct) || request.RoundTripEfficiencyPct < 85 || request.RoundTripEfficiencyPct > 95)
    {
        return Results.Problem(
            title: "Round-trip efficiency out of range",
            detail: "RoundTripEfficiencyPct must be between 85% and 95%.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    if (request.AssetReliability is not null)
    {
        var weibullProblem = ValidateWeibullRequest(request.AssetReliability);
        if (weibullProblem is not null)
        {
            return weibullProblem;
        }
    }

    var response = optimizer.Optimize(request);
    return Results.Ok(response);
})
.WithName("OptimizeIso50001Bess")
.Produces<Iso50001BessOptimizeResponse>(StatusCodes.Status200OK)
.ProducesProblem(StatusCodes.Status400BadRequest);

v1.MapPost("/reliability/weibull-pm", (WeibullMaintenanceRequest? request, IWeibullReliabilityService reliability) =>
{
    if (request is null)
    {
        return Results.Problem(
            title: "Invalid Weibull reliability payload",
            detail: "WeibullMaintenanceRequest body is required.",
            statusCode: StatusCodes.Status400BadRequest);
    }

    var validationProblem = ValidateWeibullRequest(request);
    if (validationProblem is not null)
    {
        return validationProblem;
    }

    var response = reliability.Analyze(request);
    return Results.Ok(response);
})
.WithName("AnalyzeWeibullMaintenance")
.Produces<WeibullMaintenanceResponse>(StatusCodes.Status200OK)
.ProducesProblem(StatusCodes.Status400BadRequest);

app.Run();

public partial class Program;
