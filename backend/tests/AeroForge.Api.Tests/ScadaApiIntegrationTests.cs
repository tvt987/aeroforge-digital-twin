using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AeroForge.Domain.Diagnostics;
using AeroForge.Domain.Energy;
using AeroForge.Domain.Factory;
using AeroForge.Domain.Kinematics;
using AeroForge.Domain.Quality;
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
        Assert.Equal("4.0.0", doc.RootElement.GetProperty("version").GetString());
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

    private static List<SpcBatchInput> BuildSpcBatches(double toolWearUm, double thermalUm = 0.0)
    {
        double[] baseMeans =
        [
            0.00024, -0.00028, 0.00016, -0.00018, 0.00029,
            -0.00014, -0.00022, 0.00026, -0.00019, 0.00018,
            -0.00025, 0.00021, 0.00015, -0.00027, 0.00019,
            -0.00016, 0.00027, -0.00023, 0.00014, -0.00017,
            0.00023, -0.00021, 0.00018, -0.00024, 0.00022,
            -0.00015, -0.00019, 0.00025, -0.00022, 0.00017
        ];
        double[] rangeMults =
        [
            0.96, 1.04, 0.92, 1.06, 1.01,
            0.95, 1.08, 0.94, 1.03, 0.98,
            1.05, 0.93, 1.02, 0.97, 1.07,
            0.91, 1.04, 0.99, 1.06, 0.95,
            1.02, 0.96, 1.05, 0.93, 1.01,
            1.08, 0.94, 1.03, 0.97, 1.00
        ];
        double[] template = [-0.50, -0.32, 0.00, 0.32, 0.50];

        var wearSpread = 1.0 + (toolWearUm / 1000.0) * 6.5;
        var thermalSpread = 1.0 + (thermalUm / 1000.0) * 16.0;
        var batches = new List<SpcBatchInput>(30);

        for (var i = 0; i < 30; i++)
        {
            var p = i / 29.0;
            var wearShift = toolWearUm > 0 ? (toolWearUm / 1000.0) * (0.27 + 0.95 * Math.Pow(p, 1.85)) : 0.0;
            var thermalShift = thermalUm > 0 ? (thermalUm / 1000.0) * (0.32 + 0.72 * (1.0 - Math.Exp(-p * 3.4))) : 0.0;
            var center = 25.000 + baseMeans[i] + wearShift + thermalShift;
            var range = 0.01152 * rangeMults[i] * wearSpread * thermalSpread;
            var samples = template.Select(t => Math.Round(center + t * range, 5)).ToArray();
            batches.Add(new SpcBatchInput(i + 1, samples));
        }

        return batches;
    }

    private static LineStationInput[] BuildDefaultFactoryLine(int cncRobots = 1) =>
    [
        new LineStationInput("cnc-milling", "CNC Milling", 52, cncRobots),
        new LineStationInput("deburring", "Deburring", 28, 1),
        new LineStationInput("laser-marking", "Laser Marking", 18, 1),
        new LineStationInput("optical-qa", "Optical QA", 32, 1),
        new LineStationInput("agv-palletizing", "AGV Palletizing", 24, 1)
    ];

    [Fact]
    public async Task SpcAnalyze_HealthyNominal30Batches_ReturnsWorldClassCpkAndZeroViolations()
    {
        var req = new SpcAnalyzeRequest(25.000, 0.025, BuildSpcBatches(0.0), "AF-HSG-2500-A1");

        var res = await _client.PostAsJsonAsync("/api/v1/quality/spc-analyze", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<SpcAnalyzeResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal(30, body.BatchCount);
        Assert.Equal(5, body.SubgroupSize);
        Assert.Equal(25.025, body.UslMm, 3);
        Assert.Equal(24.975, body.LslMm, 3);
        Assert.InRange(body.Cp, 1.65, 1.72);
        Assert.InRange(body.Cpk, 1.65, 1.72);
        Assert.True(body.SigmaLevel >= 5.0);
        Assert.True(body.ExpectedDpmo < 5.0);
        Assert.True(body.InControl);
        Assert.Equal("world-class", body.CapabilityStatus);
        Assert.Empty(body.Violations);
    }

    [Fact]
    public async Task SpcAnalyze_ToolWearDrift18Um_DropsCpkTo084AndTriggersAllThreeRules()
    {
        var req = new SpcAnalyzeRequest(25.000, 0.025, BuildSpcBatches(18.0));

        var res = await _client.PostAsJsonAsync("/api/v1/quality/spc-analyze", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<SpcAnalyzeResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.InRange(body.Cpk, 0.78, 0.90);
        Assert.True(body.Cp > body.Cpk);
        Assert.True(body.ExpectedDpmo > 3_000.0);
        Assert.False(body.InControl);
        Assert.Equal("incapable", body.CapabilityStatus);
        Assert.Contains(body.Violations, v => v.RuleCode == "WE-1");
        Assert.Contains(body.Violations, v => v.RuleCode == "WE-2");
        Assert.Contains(body.Violations, v => v.RuleCode == "NELSON-3");
        Assert.True(body.RecommendedOffsetMm < 0);
        Assert.StartsWith("G10 L10 P01 R-", body.RecommendedGCodeOffset);
    }

    [Fact]
    public async Task SpcAnalyze_SpindleThermalExpansion_DegradesCpAndCpkWithHighDpmo()
    {
        var req = new SpcAnalyzeRequest(25.000, 0.025, BuildSpcBatches(0.0, thermalUm: 16.0));

        var res = await _client.PostAsJsonAsync("/api/v1/quality/spc-analyze", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<SpcAnalyzeResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.True(body.Cp < 1.40);
        Assert.True(body.Cpk < 0.95);
        Assert.False(body.InControl);
        Assert.True(body.ExpectedDpmo > 3_000.0);
        Assert.True(body.Violations.Count >= 2);
    }

    [Fact]
    public async Task SpcAnalyze_SingleOutlierSpike_TriggersWe1OnlyOnOffendingBatch()
    {
        var batches = BuildSpcBatches(0.0);
        batches[11] = new SpcBatchInput(12, [25.017, 25.018, 25.019, 25.020, 25.021]);

        var res = await _client.PostAsJsonAsync(
            "/api/v1/quality/spc-analyze",
            new SpcAnalyzeRequest(25.000, 0.025, batches));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<SpcAnalyzeResponse>(JsonOpts);
        Assert.NotNull(body);
        var we1 = Assert.Single(body.Violations, v => v.RuleCode == "WE-1");
        Assert.Contains(12, we1.BatchNumbers);
        Assert.True(body.Batches[11].OutOfControl);
    }

    [Fact]
    public async Task SpcAnalyze_InvalidToleranceOrTooFewBatches_Returns400ProblemDetails()
    {
        var zeroTolRes = await _client.PostAsJsonAsync(
            "/api/v1/quality/spc-analyze",
            new SpcAnalyzeRequest(25.000, 0.0, BuildSpcBatches(0.0)));
        Assert.Equal(HttpStatusCode.BadRequest, zeroTolRes.StatusCode);

        var oneBatchRes = await _client.PostAsJsonAsync(
            "/api/v1/quality/spc-analyze",
            new SpcAnalyzeRequest(25.000, 0.025, [new SpcBatchInput(1, [25.0, 25.0, 25.0, 25.0, 25.0])]));
        Assert.Equal(HttpStatusCode.BadRequest, oneBatchRes.StatusCode);
    }

    [Fact]
    public async Task SpcAnalyze_UnsupportedSubgroupSizeOrMismatchedSamples_Returns400BadRequest()
    {
        var sizeOneRes = await _client.PostAsJsonAsync(
            "/api/v1/quality/spc-analyze",
            new SpcAnalyzeRequest(25.000, 0.025, [new SpcBatchInput(1, [25.0]), new SpcBatchInput(2, [25.0])]));
        Assert.Equal(HttpStatusCode.BadRequest, sizeOneRes.StatusCode);

        var mismatchRes = await _client.PostAsJsonAsync(
            "/api/v1/quality/spc-analyze",
            new SpcAnalyzeRequest(25.000, 0.025, [
                new SpcBatchInput(1, [25.0, 25.0, 25.0, 25.0, 25.0]),
                new SpcBatchInput(2, [25.0, 25.0, 25.0])
            ]));
        Assert.Equal(HttpStatusCode.BadRequest, mismatchRes.StatusCode);
    }

    [Fact]
    public async Task LineBalance_DefaultFiveStationLine_IdentifiesCncMillingBottleneckAndViolatedTakt()
    {
        var req = new LineBalanceRequest(BuildDefaultFactoryLine(cncRobots: 1), ShiftHours: 8.0, TargetDemandUnits: 800);

        var res = await _client.PostAsJsonAsync("/api/v1/factory/line-balance", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<LineBalanceResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal(36.0, body.TaktTimeSec, 2);
        Assert.False(body.TaktCompliant);
        Assert.Equal("cnc-milling", body.BottleneckStationId);
        Assert.Equal(52.0, body.BottleneckCycleTimeSec, 2);
        Assert.Equal(59.2, body.LineBalanceEfficiencyPct, 1);
        Assert.Equal(69.2, body.HourlyThroughputUnits, 1);
        Assert.Equal(553, body.ShiftCapacityUnits);
        Assert.Equal(-247, body.DemandGapUnits);
        Assert.Equal("ADD_PARALLEL_ROBOT", body.Recommendation.Action);
        Assert.Equal("cnc-milling", body.Recommendation.StationId);
        Assert.Equal(2, body.Recommendation.RecommendedRobots);
        Assert.Equal(80.0, body.Recommendation.ProjectedEfficiencyPct, 1);
    }

    [Fact]
    public async Task LineBalance_AutoBalancedCncMilling2xRobots_AchievesTaktAnd80PctEfficiency()
    {
        var req = new LineBalanceRequest(BuildDefaultFactoryLine(cncRobots: 2), ShiftHours: 8.0, TargetDemandUnits: 800);

        var res = await _client.PostAsJsonAsync("/api/v1/factory/line-balance", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<LineBalanceResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.True(body.TaktCompliant);
        Assert.Equal("optical-qa", body.BottleneckStationId);
        Assert.Equal(32.0, body.BottleneckCycleTimeSec, 2);
        Assert.Equal(80.0, body.LineBalanceEfficiencyPct, 1);
        Assert.Equal(112.5, body.HourlyThroughputUnits, 1);
        Assert.Equal(900, body.ShiftCapacityUnits);
        Assert.Equal(100, body.DemandGapUnits);
        Assert.Equal(900L * 420_000L, body.ShiftRevenueCapacityVnd);
        Assert.True(body.ShiftRevenueCapacityUsd > 14_000);
    }

    [Fact]
    public async Task LineBalance_BottleneckAlreadyAtThreeRobots_RecommendsKaizenCycleReduction()
    {
        var stations = new[]
        {
            new LineStationInput("cnc-milling", "CNC Milling", 65, ParallelRobots: 3),
            new LineStationInput("deburring", "Deburring", 16, 1),
            new LineStationInput("laser-marking", "Laser Marking", 14, 1),
            new LineStationInput("optical-qa", "Optical QA", 18, 1),
            new LineStationInput("agv-palletizing", "AGV Palletizing", 15, 1)
        };

        var res = await _client.PostAsJsonAsync(
            "/api/v1/factory/line-balance",
            new LineBalanceRequest(stations, ShiftHours: 8.0, TargetDemandUnits: 1200));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<LineBalanceResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal("cnc-milling", body.BottleneckStationId);
        Assert.Equal("KAIZEN_CYCLE_REDUCTION", body.Recommendation.Action);
        Assert.Equal(3, body.Recommendation.RecommendedRobots);
        Assert.True(body.Recommendation.ProjectedBottleneckSec < body.BottleneckCycleTimeSec);
    }

    [Fact]
    public async Task LineBalance_UniformStationCycles_Yields100PercentLineBalanceEfficiency()
    {
        var uniform = new[]
        {
            new LineStationInput("cnc-milling", "CNC Milling", 30, 1),
            new LineStationInput("deburring", "Deburring", 30, 1),
            new LineStationInput("laser-marking", "Laser Marking", 30, 1),
            new LineStationInput("optical-qa", "Optical QA", 30, 1),
            new LineStationInput("agv-palletizing", "AGV Palletizing", 30, 1)
        };

        var res = await _client.PostAsJsonAsync(
            "/api/v1/factory/line-balance",
            new LineBalanceRequest(uniform, ShiftHours: 8.0, TargetDemandUnits: 900));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<LineBalanceResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal(100.0, body.LineBalanceEfficiencyPct, 1);
        Assert.Equal(0.0, body.BalanceDelayPct, 1);
        Assert.True(body.TaktCompliant);
        Assert.Equal(120.0, body.HourlyThroughputUnits, 1);
    }

    [Fact]
    public async Task LineBalance_EmptyStationsOrInvalidParameters_Returns400ProblemDetails()
    {
        var emptyRes = await _client.PostAsJsonAsync(
            "/api/v1/factory/line-balance",
            new LineBalanceRequest([], ShiftHours: 8.0, TargetDemandUnits: 800));
        Assert.Equal(HttpStatusCode.BadRequest, emptyRes.StatusCode);

        var badCycleRes = await _client.PostAsJsonAsync(
            "/api/v1/factory/line-balance",
            new LineBalanceRequest([new LineStationInput("cnc", "CNC", CycleTimeSec: 0, ParallelRobots: 1)]));
        Assert.Equal(HttpStatusCode.BadRequest, badCycleRes.StatusCode);

        var badDemandRes = await _client.PostAsJsonAsync(
            "/api/v1/factory/line-balance",
            new LineBalanceRequest(BuildDefaultFactoryLine(), ShiftHours: 8.0, TargetDemandUnits: 0));
        Assert.Equal(HttpStatusCode.BadRequest, badDemandRes.StatusCode);
    }

    [Fact]
    public async Task LineBalance_HigherDemandTarget_TightensTaktAndFlagsMultipleOverTaktStations()
    {
        var req = new LineBalanceRequest(BuildDefaultFactoryLine(cncRobots: 1), ShiftHours: 8.0, TargetDemandUnits: 1000);

        var res = await _client.PostAsJsonAsync("/api/v1/factory/line-balance", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<LineBalanceResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal(28.8, body.TaktTimeSec, 2);
        var overTaktIds = body.Stations.Where(s => s.ExceedsTakt).Select(s => s.Id).ToArray();
        Assert.Equal(["cnc-milling", "optical-qa"], overTaktIds);
    }
}
