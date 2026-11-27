using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AeroForge.Domain.Diagnostics;
using AeroForge.Domain.Energy;
using AeroForge.Domain.Kinematics;
using AeroForge.Domain.Sequencer;
using Microsoft.AspNetCore.Mvc.Testing;

namespace AeroForge.Api.Tests;

public sealed class ScadaApiIntegrationTests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    public ScadaApiIntegrationTests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    [Fact]
    public async Task GetHealth_ReturnsHealthyNet10Payload()
    {
        var res = await _client.GetAsync("/health");
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        using var doc = JsonDocument.Parse(await res.Content.ReadAsStringAsync());
        Assert.Equal("healthy", doc.RootElement.GetProperty("status").GetString());
        Assert.Equal("AeroForge.Api", doc.RootElement.GetProperty("service").GetString());
        Assert.Equal("2.0.0", doc.RootElement.GetProperty("version").GetString());
    }

    [Fact]
    public async Task ValidateProgram_ValidSixAxisWeldSequence_ReturnsSafeTcpPathAndCycleTime()
    {
        var req = new ValidateProgramRequest(
            Waypoints: new[]
            {
                new GCodeWaypointRequest("wp-1", "Approach", "G00", new JointAngles(-42, 14, 18, 34, 0, 80), 450, 0),
                new GCodeWaypointRequest("wp-2", "Laser On", "M03", new JointAngles(14, 28, 20, 34, -36, 14), 180, 0.4),
                new GCodeWaypointRequest("wp-3", "Weld Pass", "G01", new JointAngles(32, 29, 16, 38, 40, 14), 160, 0),
                new GCodeWaypointRequest("wp-4", "Laser Off", "M05", new JointAngles(32, 24, 14, 34, 10, 16), 220, 0.4),
                new GCodeWaypointRequest("wp-5", "Dwell QA", "G04", new JointAngles(28, 20, 12, 30, 0, 22), 200, 1.4),
                new GCodeWaypointRequest("wp-6", "Home", "G00", new JointAngles(0, 4, 4, 24, 0, 78), 480, 0)
            },
            PayloadKg: 16.0
        );

        var res = await _client.PostAsJsonAsync("/api/v1/robot/validate-program", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<ValidateProgramResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.True(body.Valid);
        Assert.True(body.SafeToExecute);
        Assert.Empty(body.Violations);
        Assert.Equal(6, body.TcpPath.Count);
        Assert.True(body.TotalCycleTimeSec > 4.0);
        Assert.True(body.TotalPathLengthMm > 300.0);
        Assert.True(body.MinClearanceZMm >= RobotGeometry.TableSafetyGuardZMm);
        Assert.Contains("M03 S1800", body.GCodeListing);
    }

    [Fact]
    public async Task ValidateProgram_FloorCollisionUnder120Mm_RejectsWithFloorCollisionGuard()
    {
        var req = new ValidateProgramRequest(
            Waypoints: new[]
            {
                new GCodeWaypointRequest("wp-safe", "Approach", "G00", new JointAngles(0, 10, 10, 20, 0, 75), 400, 0),
                new GCodeWaypointRequest("wp-crash", "Unsafe Table Dip", "G01", new JointAngles(20, 52, 48, -18, 0, 20), 150, 0)
            }
        );

        var res = await _client.PostAsJsonAsync("/api/v1/robot/validate-program", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<ValidateProgramResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.False(body.Valid);
        Assert.False(body.SafeToExecute);
        Assert.True(body.MinClearanceZMm < RobotGeometry.TableSafetyGuardZMm);
        Assert.Contains(body.Violations, v => v.Code == "FLOOR_COLLISION" && v.WaypointId == "wp-crash");
    }

    [Fact]
    public async Task ValidateProgram_JointAngleExceedsHardwareLimit_ReportsJointLimitViolation()
    {
        var req = new ValidateProgramRequest(
            Waypoints: new[]
            {
                new GCodeWaypointRequest("wp-over", "Over-limit J1/J2", "G00", new JointAngles(205, 95, 10, 0, 0, 50), 300, 0)
            }
        );

        var res = await _client.PostAsJsonAsync("/api/v1/robot/validate-program", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<ValidateProgramResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.False(body.SafeToExecute);
        Assert.True(body.Violations.Count(v => v.Code == "JOINT_LIMIT") >= 2);
    }

    [Fact]
    public async Task ValidateProgram_RawIsoGCodeScript_ParsesCartesianIkAndValidates()
    {
        var script = """
            % O9010
            N10 G00 X900 Y0 Z940 (APPROACH)
            N20 M03 (LASER ON)
            N30 G01 X980 Y-220 Z840 F180 (WELD PASS)
            N40 M05 (LASER OFF)
            N50 G04 P1.5 (DWELL QA)
            M30
            """;

        var res = await _client.PostAsJsonAsync(
            "/api/v1/robot/validate-program",
            new ValidateProgramRequest(RawGCodeScript: script));

        Assert.Equal(HttpStatusCode.OK, res.StatusCode);
        var body = await res.Content.ReadFromJsonAsync<ValidateProgramResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.True(body.SafeToExecute);
        Assert.Equal(5, body.TcpPath.Count);
        Assert.True(body.LaserOnDurationSec > 0);
    }

    [Fact]
    public async Task ValidateProgram_EmptyRequest_Returns400ProblemDetails()
    {
        var res = await _client.PostAsJsonAsync("/api/v1/robot/validate-program", new ValidateProgramRequest());
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task VibrationRul_ZoneANominal_GeneratesZeroWorkOrdersAndHighRul()
    {
        var req = new VibrationRulRequest("CNC-SPINDLE-02", RmsVelocityMmS: 1.15, SpindleTempC: 58.2, BpfiAmplitudeMmS: 0.34);

        var res = await _client.PostAsJsonAsync("/api/v1/diagnostics/vibration-rul", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<VibrationRulResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal("A", body.Iso10816Zone);
        Assert.Equal("nominal", body.SeverityLevel);
        Assert.Empty(body.WorkOrders);
        Assert.True(body.RulHours > 4000);
        Assert.True(body.HealthIndexPct >= 85);
    }

    [Fact]
    public async Task VibrationRul_ZoneCElevated_GeneratesP2HighWorkOrder()
    {
        var req = new VibrationRulRequest("CNC-SPINDLE-02", RmsVelocityMmS: 6.4, SpindleTempC: 72.0, BpfiAmplitudeMmS: 2.8);

        var res = await _client.PostAsJsonAsync("/api/v1/diagnostics/vibration-rul", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<VibrationRulResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal("C", body.Iso10816Zone);
        Assert.Equal("warning", body.SeverityLevel);
        Assert.Single(body.WorkOrders);
        Assert.Equal("P2-HIGH", body.WorkOrders[0].Priority);
    }

    [Fact]
    public async Task VibrationRul_ZoneDBearingCrackAndOverheat_GeneratesCriticalWorkOrdersAndHighRoi()
    {
        var req = new VibrationRulRequest(
            "CNC-SPINDLE-02",
            RmsVelocityMmS: 13.85,
            SpindleTempC: 112.2,
            BpfiAmplitudeMmS: 10.19,
            DowntimeCostPerHrVnd: 48_000_000,
            PlannedEventsPerYear: 6
        );

        var res = await _client.PostAsJsonAsync("/api/v1/diagnostics/vibration-rul", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<VibrationRulResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal("D", body.Iso10816Zone);
        Assert.Equal("critical", body.SeverityLevel);
        Assert.True(body.RulHours < 500);
        Assert.Equal(2, body.WorkOrders.Count);
        Assert.All(body.WorkOrders, wo => Assert.Equal("P1-CRITICAL", wo.Priority));
        Assert.Contains(body.WorkOrders[0].SpareParts, p => p.Sku == "SKF-7014-CD-P4A");
        Assert.True(body.RoiEstimate.AnnualOpexSavingsVnd > 3_000_000_000);
        Assert.True(body.RoiEstimate.AnnualOpexSavingsUsd > 120_000);
    }

    [Fact]
    public async Task VibrationRul_NegativeRms_Returns400BadRequest()
    {
        var req = new VibrationRulRequest("CNC-SPINDLE-02", RmsVelocityMmS: -3.5, SpindleTempC: 60.0);
        var res = await _client.PostAsJsonAsync("/api/v1/diagnostics/vibration-rul", req);
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }

    [Fact]
    public async Task EvnOptimize_SolarAndBess_SavesSignificantlyMoreThanZeroBess()
    {
        var noBessRes = await _client.PostAsJsonAsync(
            "/api/v1/energy/evn-optimize",
            new EvnOptimizeRequest(SolarKwp: 450, BessKwh: 0, ShiftUtilizationPct: 85));
        var withBessRes = await _client.PostAsJsonAsync(
            "/api/v1/energy/evn-optimize",
            new EvnOptimizeRequest(SolarKwp: 450, BessKwh: 600, ShiftUtilizationPct: 85));

        Assert.Equal(HttpStatusCode.OK, noBessRes.StatusCode);
        Assert.Equal(HttpStatusCode.OK, withBessRes.StatusCode);

        var noBess = await noBessRes.Content.ReadFromJsonAsync<EvnOptimizeResponse>(JsonOpts);
        var withBess = await withBessRes.Content.ReadFromJsonAsync<EvnOptimizeResponse>(JsonOpts);

        Assert.NotNull(noBess);
        Assert.NotNull(withBess);
        Assert.Equal(24, withBess.Hourly.Count);
        Assert.True(withBess.MonthlySavingsVnd > noBess.MonthlySavingsVnd);
        Assert.True(withBess.PeakShavingPct > noBess.PeakShavingPct);
        Assert.True(withBess.AnnualCo2AvoidedTons > 400);
        Assert.True(withBess.PaybackYears > 0 && withBess.PaybackYears < 8);
    }

    [Fact]
    public async Task EvnOptimize_OutOfBoundsSolarKwp_Returns400BadRequest()
    {
        var res = await _client.PostAsJsonAsync(
            "/api/v1/energy/evn-optimize",
            new EvnOptimizeRequest(SolarKwp: 5000, BessKwh: 400, ShiftUtilizationPct: 85));
        Assert.Equal(HttpStatusCode.BadRequest, res.StatusCode);
    }
}
