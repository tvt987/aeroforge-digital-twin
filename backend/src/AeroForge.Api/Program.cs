using System.Text.Json;
using System.Text.Json.Serialization;
using AeroForge.Domain.Diagnostics;
using AeroForge.Domain.Energy;
using AeroForge.Domain.Sequencer;

var builder = WebApplication.CreateBuilder(args);

builder.Services.ConfigureHttpJsonOptions(options =>
{
    options.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
    options.SerializerOptions.DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull;
});

builder.Services.AddProblemDetails();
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
    version = "2.0.0",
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

app.Run();

public partial class Program;
