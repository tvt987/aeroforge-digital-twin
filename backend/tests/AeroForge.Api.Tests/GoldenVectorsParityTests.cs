using System.Text.Json;
using AeroForge.Domain.Diagnostics;
using AeroForge.Domain.Energy;
using AeroForge.Domain.Factory;
using AeroForge.Domain.Kinematics;
using AeroForge.Domain.Quality;
using AeroForge.Domain.Reliability;
using AeroForge.Domain.Sequencer;

namespace AeroForge.Api.Tests;

public sealed class GoldenVectorsParityTests
{
    private static readonly JsonDocument GoldenDoc = LoadGoldenVectors();

    private static JsonDocument LoadGoldenVectors()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null)
        {
            var candidate = Path.Combine(dir.FullName, "tests", "golden_vectors.json");
            if (File.Exists(candidate))
            {
                return JsonDocument.Parse(File.ReadAllText(candidate));
            }

            dir = dir.Parent;
        }

        throw new FileNotFoundException("Could not locate shared tests/golden_vectors.json.");
    }

    private static JointAngles ReadJointAngles(JsonElement el) => new(
        el.GetProperty("j1").GetDouble(),
        el.GetProperty("j2").GetDouble(),
        el.GetProperty("j3").GetDouble(),
        el.GetProperty("j4").GetDouble(),
        el.GetProperty("j5").GetDouble(),
        el.GetProperty("gripper").GetDouble()
    );

    private static Point3DMm ReadPoint3D(JsonElement el) => new(
        el.GetProperty("x").GetDouble(),
        el.GetProperty("y").GetDouble(),
        el.GetProperty("z").GetDouble()
    );

    private static List<GCodeWaypointRequest> ReadWaypoints(JsonElement arr)
    {
        var list = new List<GCodeWaypointRequest>();
        foreach (var wp in arr.EnumerateArray())
        {
            list.Add(new GCodeWaypointRequest(
                wp.GetProperty("id").GetString()!,
                wp.GetProperty("label").GetString()!,
                wp.GetProperty("command").GetString()!,
                ReadJointAngles(wp.GetProperty("angles")),
                wp.GetProperty("feedRateMmS").GetDouble(),
                wp.GetProperty("dwellSec").GetDouble()
            ));
        }

        return list;
    }

    [Fact]
    public void KinematicsGeometryConstants_MatchSharedGoldenVectors()
    {
        var g = GoldenDoc.RootElement.GetProperty("kinematicsGeometryMm");
        Assert.Equal(RobotGeometry.BaseHeightD1Mm, g.GetProperty("d1").GetDouble());
        Assert.Equal(RobotGeometry.ShoulderOffsetA1Mm, g.GetProperty("a1").GetDouble());
        Assert.Equal(RobotGeometry.UpperArmL2Mm, g.GetProperty("l2").GetDouble());
        Assert.Equal(RobotGeometry.ForearmL3Mm, g.GetProperty("l3").GetDouble());
        Assert.Equal(RobotGeometry.WristToolL4Mm, g.GetProperty("l4").GetDouble());
        Assert.Equal(RobotGeometry.TableSafetyGuardZMm, g.GetProperty("clearanceZMinMm").GetDouble());
        Assert.Equal(RobotGeometry.InnerSingularityRadiusMm, g.GetProperty("horizontalReachMinMm").GetDouble());
        Assert.Equal(RobotGeometry.MaxAllowedReachMm, g.GetProperty("totalReachMaxMm").GetDouble());
    }

    [Fact]
    public void ForwardKinematics_AllGoldenPoses_MatchTypeScriptEngineIdentically()
    {
        foreach (var vec in GoldenDoc.RootElement.GetProperty("forwardKinematicsVectors").EnumerateArray())
        {
            var angles = ReadJointAngles(vec.GetProperty("angles"));
            var payloadKg = vec.GetProperty("payloadKg").GetDouble();
            var exp = vec.GetProperty("expected");

            var fk = RobotKinematicsEngine.ComputeForwardKinematics(angles, payloadKg);

            var expTip = ReadPoint3D(exp.GetProperty("endEffectorMm"));
            Assert.InRange(Math.Abs(fk.EndEffectorMm.X - expTip.X), 0, 0.2);
            Assert.InRange(Math.Abs(fk.EndEffectorMm.Y - expTip.Y), 0, 0.2);
            Assert.InRange(Math.Abs(fk.EndEffectorMm.Z - expTip.Z), 0, 0.2);
            Assert.InRange(Math.Abs(fk.ClearanceZMm - exp.GetProperty("clearanceZMm").GetDouble()), 0, 0.2);
            Assert.InRange(Math.Abs(fk.HorizontalReachMm - exp.GetProperty("horizontalReachMm").GetDouble()), 0, 0.2);
            Assert.InRange(Math.Abs(fk.TotalReachMm - exp.GetProperty("totalReachMm").GetDouble()), 0, 0.2);
            Assert.Equal(exp.GetProperty("withinEnvelope").GetBoolean(), fk.WithinEnvelope);
            Assert.InRange(Math.Abs(fk.JointTorquesNm.J2 - exp.GetProperty("jointTorquesNm").GetProperty("j2").GetDouble()), 0, 0.2);
            Assert.Equal(exp.GetProperty("peakLoadPct").GetInt32(), fk.PeakLoadPct);
        }
    }

    [Fact]
    public void InverseKinematics_AllGoldenTargets_MatchTypeScriptEngineIdentically()
    {
        foreach (var vec in GoldenDoc.RootElement.GetProperty("inverseKinematicsVectors").EnumerateArray())
        {
            var inp = vec.GetProperty("input");
            var exp = vec.GetProperty("expected");
            var target = ReadPoint3D(inp.GetProperty("targetMm"));

            var ik = RobotKinematicsEngine.SolveInverseKinematics(
                target,
                inp.GetProperty("toolPitchDeg").GetDouble(),
                inp.GetProperty("j5Deg").GetDouble(),
                inp.GetProperty("gripper").GetDouble());

            var expAngles = ReadJointAngles(exp.GetProperty("angles"));
            Assert.Equal(exp.GetProperty("reachable").GetBoolean(), ik.Reachable);
            Assert.Equal(exp.GetProperty("clamped").GetBoolean(), ik.Clamped);
            Assert.InRange(Math.Abs(ik.Angles.J1 - expAngles.J1), 0, 0.05);
            Assert.InRange(Math.Abs(ik.Angles.J2 - expAngles.J2), 0, 0.05);
            Assert.InRange(Math.Abs(ik.Angles.J3 - expAngles.J3), 0, 0.05);
            Assert.InRange(Math.Abs(ik.Angles.J4 - expAngles.J4), 0, 0.05);
            Assert.InRange(Math.Abs(ik.PositionErrorMm - exp.GetProperty("positionErrorMm").GetDouble()), 0, 0.2);
        }
    }

    [Fact]
    public void GCodeSafetyInterlocks_AllGoldenPrograms_MatchTypeScriptEngineIdentically()
    {
        var gcodeRoot = GoldenDoc.RootElement.GetProperty("gcodeSafetyVectors");

        var nom = gcodeRoot.GetProperty("nominalWeldProgram");
        var nomRes = GCodeProgramValidator.ValidateProgram(ReadWaypoints(nom.GetProperty("waypoints")));
        var nomExp = nom.GetProperty("expected");
        Assert.Equal(nomExp.GetProperty("valid").GetBoolean(), nomRes.Valid);
        Assert.Equal(nomExp.GetProperty("safeToExecute").GetBoolean(), nomRes.SafeToExecute);
        Assert.InRange(Math.Abs(nomRes.TotalCycleTimeSec - nomExp.GetProperty("totalCycleTimeSec").GetDouble()), 0, 0.05);
        Assert.InRange(Math.Abs(nomRes.TotalPathLengthMm - nomExp.GetProperty("totalPathLengthMm").GetDouble()), 0, 0.5);
        Assert.InRange(Math.Abs(nomRes.LaserOnDurationSec - nomExp.GetProperty("laserOnDurationSec").GetDouble()), 0, 0.05);
        Assert.InRange(Math.Abs(nomRes.MinClearanceZMm - nomExp.GetProperty("minClearanceZMm").GetDouble()), 0, 0.2);

        var kill = gcodeRoot.GetProperty("g00LaserKillInterlock");
        var killRes = GCodeProgramValidator.ValidateProgram(ReadWaypoints(kill.GetProperty("waypoints")));
        var expectedFlags = kill.GetProperty("expected").GetProperty("segmentLaserFlags")
            .EnumerateArray().Select(e => e.GetBoolean()).ToList();
        Assert.Equal(expectedFlags, killRes.TcpPath.Select(p => p.LaserActive).ToList());
        Assert.Equal(0.0, killRes.LaserOnDurationSec);

        var col = gcodeRoot.GetProperty("floorCollisionGuard");
        var colRes = GCodeProgramValidator.ValidateProgram(ReadWaypoints(col.GetProperty("waypoints")));
        Assert.False(colRes.SafeToExecute);
        Assert.True(colRes.MinClearanceZMm < 120.0);
        Assert.Contains(colRes.Violations, v => v.Code == "FLOOR_COLLISION");

        var sing = gcodeRoot.GetProperty("innerSingularityGuard");
        var singRes = GCodeProgramValidator.ValidateProgram(ReadWaypoints(sing.GetProperty("waypoints")));
        Assert.False(singRes.SafeToExecute);
        Assert.Contains(singRes.Violations, v => v.Code == "INNER_SINGULARITY");
    }

    [Fact]
    public void OeeIdentity_AllGoldenScenarios_VerifyExactProductUnder1e6()
    {
        foreach (var vec in GoldenDoc.RootElement.GetProperty("oeeIdentityVectors").EnumerateArray())
        {
            var flt = vec.GetProperty("faults");
            var flags = new ActiveFaultFlags(
                SpindleOverheat: flt.GetProperty("spindleOverheat").GetBoolean(),
                BearingCrack: flt.GetProperty("bearingCrack").GetBoolean(),
                ConveyorJam: flt.GetProperty("conveyorJam").GetBoolean(),
                GridSag: flt.GetProperty("gridSag").GetBoolean()
            );

            var res = OeeTelemetryEngine.Compute(
                flags,
                vec.GetProperty("liveQaPassed").GetInt32(),
                vec.GetProperty("liveQaRejected").GetInt32());

            var exp = vec.GetProperty("expected");
            Assert.Equal(exp.GetProperty("availabilityPct").GetDouble(), res.AvailabilityPct, 2);
            Assert.Equal(exp.GetProperty("performancePct").GetDouble(), res.PerformancePct, 2);
            Assert.Equal(exp.GetProperty("qualityPct").GetDouble(), res.QualityPct, 2);
            Assert.Equal(exp.GetProperty("oeePct").GetDouble(), res.OeePct, 2);

            var exactProduct = (res.AvailabilityPct * res.PerformancePct * res.QualityPct) / 10_000.0;
            Assert.True(Math.Abs(exactProduct - exp.GetProperty("oeeExactPct").GetDouble()) < 1e-6);
            Assert.Equal(exp.GetProperty("spindleTempC").GetDouble(), res.SpindleTempC, 1);
            Assert.Equal(exp.GetProperty("statusLevel").GetString(), res.StatusLevel);
        }
    }

    [Fact]
    public void Iso10816Zones_AllGoldenBoundaries_MatchIdentically()
    {
        foreach (var vec in GoldenDoc.RootElement.GetProperty("iso10816ZoneVectors").EnumerateArray())
        {
            var rms = vec.GetProperty("rmsVelocityMmS").GetDouble();
            var expZone = vec.GetProperty("expectedZone").GetString();
            Assert.Equal(expZone, VibrationDiagnosticsEngine.ClassifyIso10816Zone(rms));
        }
    }

    [Fact]
    public void SixSigmaSpc_AllGoldenDatasets_MatchCpkAndRulesIdentically()
    {
        foreach (var vec in GoldenDoc.RootElement.GetProperty("spcSixSigmaVectors").EnumerateArray())
        {
            var batches = vec.GetProperty("batches").EnumerateArray().Select(b => new SpcBatchInput(
                b.GetProperty("batchNumber").GetInt32(),
                b.GetProperty("samples").EnumerateArray().Select(s => s.GetDouble()).ToList()
            )).ToList();

            var res = SpcQualityEngine.Analyze(new SpcAnalyzeRequest(
                vec.GetProperty("targetMm").GetDouble(),
                vec.GetProperty("toleranceMm").GetDouble(),
                batches));

            var exp = vec.GetProperty("expected");
            Assert.InRange(Math.Abs(res.GrandMeanMm - exp.GetProperty("grandMeanMm").GetDouble()), 0, 1e-4);
            Assert.InRange(Math.Abs(res.AverageRangeMm - exp.GetProperty("averageRangeMm").GetDouble()), 0, 1e-4);
            Assert.InRange(Math.Abs(res.Cp - exp.GetProperty("cp").GetDouble()), 0, 0.02);
            Assert.InRange(Math.Abs(res.Cpk - exp.GetProperty("cpk").GetDouble()), 0, 0.02);
            Assert.Equal(exp.GetProperty("inControl").GetBoolean(), res.InControl);
            Assert.Equal(exp.GetProperty("capabilityStatus").GetString(), res.CapabilityStatus);

            var expRules = exp.GetProperty("violationCodes").EnumerateArray().Select(r => r.GetString()!).ToList();
            Assert.Equal(expRules, res.Violations.Select(v => v.RuleCode).ToList());
        }
    }

    [Fact]
    public void WeibullReliability_AllGoldenAssetsAndMonotonicity_MatchIdentically()
    {
        var wRoot = GoldenDoc.RootElement.GetProperty("weibullReliabilityVectors");
        foreach (var asset in wRoot.GetProperty("assets").EnumerateArray())
        {
            var inp = asset.GetProperty("input");
            var exp = asset.GetProperty("expected");
            var res = WeibullMaintenanceEngine.Analyze(new WeibullMaintenanceRequest(
                AssetId: inp.GetProperty("assetId").GetString()!,
                OperatingHours: inp.GetProperty("operatingHours").GetDouble(),
                BetaShape: inp.GetProperty("betaShape").GetDouble(),
                EtaScaleHours: inp.GetProperty("etaScaleHours").GetDouble(),
                MttrHours: inp.GetProperty("mttrHours").GetDouble(),
                UnplannedDowntimeCostPerHrUsd: inp.GetProperty("unplannedDowntimeCostPerHrUsd").GetDouble(),
                PlannedPmCostUsd: inp.GetProperty("plannedPmCostUsd").GetDouble()
            ));

            Assert.InRange(Math.Abs(res.ReliabilityPct - exp.GetProperty("reliabilityPct").GetDouble()), 0, 0.02);
            Assert.InRange(Math.Abs(res.MtbfHours - exp.GetProperty("mtbfHours").GetInt32()), 0, 1);
            Assert.InRange(Math.Abs(res.MedianRulHours - exp.GetProperty("medianRulHours").GetInt32()), 0, 1);
            Assert.InRange(Math.Abs(res.OptimalPmIntervalHours - exp.GetProperty("optimalPmIntervalHours").GetInt32()), 0, 2);
            Assert.InRange(Math.Abs(res.OptimalCostPerHrUsd - exp.GetProperty("optimalCostPerHrUsd").GetDouble()), 0, 0.01);
            Assert.True(res.OptimalCostPerHrUsd < res.ReactiveCostPerHrUsd);
            Assert.Equal(exp.GetProperty("pmActionStatus").GetString(), res.PmActionStatus);
        }

        var sweep = wRoot.GetProperty("monotonicitySweep");
        var eta = sweep.GetProperty("etaScaleHours").GetDouble();
        var beta = sweep.GetProperty("betaShape").GetDouble();
        double prevR = 2.0;
        double prevRul = double.PositiveInfinity;
        foreach (var pt in sweep.GetProperty("points").EnumerateArray())
        {
            var h = pt.GetProperty("hours").GetDouble();
            var r = WeibullMaintenanceEngine.WeibullReliability(h, eta, beta);
            var rul = WeibullMaintenanceEngine.WeibullConditionalMedianRul(h, eta, beta);
            Assert.InRange(Math.Abs(r - pt.GetProperty("reliability").GetDouble()), 0, 1e-5);
            Assert.InRange(Math.Abs(rul - pt.GetProperty("medianRulHours").GetDouble()), 0, 0.05);
            Assert.True(r < prevR);
            Assert.True(rul < prevRul);
            prevR = r;
            prevRul = rul;
        }
    }

    [Fact]
    public void Iso50001Bess_GoldenVector_MatchesEnergyConservationAndSavings()
    {
        var vec = GoldenDoc.RootElement.GetProperty("iso50001BessVector");
        var inp = vec.GetProperty("input");
        var exp = vec.GetProperty("expected");

        var res = Iso50001BessOptimizer.Optimize(new Iso50001BessOptimizeRequest(
            FactoryPeakLoadKw: inp.GetProperty("factoryPeakLoadKw").GetDouble(),
            RooftopSolarKwp: inp.GetProperty("rooftopSolarKwp").GetDouble(),
            BessCapacityKwh: inp.GetProperty("bessCapacityKwh").GetDouble(),
            RoundTripEfficiencyPct: inp.GetProperty("roundTripEfficiencyPct").GetDouble()
        ));

        Assert.InRange(Math.Abs(res.DailyLoadKwh - exp.GetProperty("dailyLoadKwh").GetDouble()), 0, 0.2);
        Assert.InRange(Math.Abs(res.DailySolarGenKwh - exp.GetProperty("dailySolarGenKwh").GetDouble()), 0, 0.2);
        Assert.True(Math.Abs(res.EnergyBalanceResidualKwh) < 1e-3);
        Assert.True(res.MinSocPct >= 10.0);
        Assert.True(res.MaxSocPct <= 100.0);
        Assert.InRange(Math.Abs(res.MonthlySavingsVnd - exp.GetProperty("monthlySavingsVnd").GetInt64()), 0, 5000);
        Assert.InRange(Math.Abs(res.PeakDemandShavingKw - exp.GetProperty("peakDemandShavingKw").GetDouble()), 0, 0.2);
    }
}
