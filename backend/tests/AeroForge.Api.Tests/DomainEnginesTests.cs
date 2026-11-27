using AeroForge.Domain.Diagnostics;
using AeroForge.Domain.Energy;
using AeroForge.Domain.Factory;
using AeroForge.Domain.Kinematics;
using AeroForge.Domain.Quality;
using AeroForge.Domain.Sequencer;

namespace AeroForge.Api.Tests;

public sealed class DomainEnginesTests
{
    [Fact]
    public void ForwardKinematics_HomePose_ComputesExactGeometryAndWithinEnvelope()
    {
        var fk = RobotKinematicsEngine.ComputeForwardKinematics(RobotGeometry.HomeAngles, payloadKg: 14);

        // At J1=0, J2=0, J3=0, J4=0 -> elbow at (160, 1240, 0), wrist at (800, 1240, 0), tip at (1040, 1240, 0)
        Assert.Equal(160.0, fk.ElbowMm.X, 1);
        Assert.Equal(1240.0, fk.ElbowMm.Y, 1);
        Assert.Equal(1040.0, fk.EndEffectorMm.X, 1);
        Assert.Equal(1240.0, fk.ClearanceZMm, 1);
        Assert.True(fk.WithinEnvelope);
        Assert.True(fk.JointTorquesNm.J2 > 150.0);
    }

    [Fact]
    public void InverseKinematics_ReachableWeldTarget_RoundTripsUnder5MmError()
    {
        var target = new Point3DMm(980, 840, -260);
        var ik = RobotKinematicsEngine.SolveInverseKinematics(target, toolPitchDeg: 158, j5Deg: -35, gripper: 10);

        Assert.True(ik.Reachable);
        Assert.False(ik.Clamped);
        Assert.True(ik.PositionErrorMm <= 5.0);
    }

    [Fact]
    public void ForwardKinematics_TableCollisionPose_FlagsOutsideEnvelopeBelow120Mm()
    {
        var collisionAngles = new JointAngles(20, 52, 48, -18, 0, 20);
        var fk = RobotKinematicsEngine.ComputeForwardKinematics(collisionAngles);

        Assert.True(fk.ClearanceZMm < RobotGeometry.TableSafetyGuardZMm);
        Assert.False(fk.WithinEnvelope);
    }

    [Fact]
    public void GCodeValidator_InnerSingularity_RejectsWaypointUnder180MmRadius()
    {
        var innerWaypoint = new GCodeWaypointRequest(
            "wp-inner",
            "Column Collision",
            "G00",
            new JointAngles(0, -30, -30, -30, 0, 50)
        );

        var res = GCodeProgramValidator.ValidateProgram(new[] { innerWaypoint });

        Assert.False(res.SafeToExecute);
        Assert.Contains(res.Violations, v => v.Code == "INNER_SINGULARITY");
    }

    [Fact]
    public void GCodeValidator_SlowerFeedRate_IncreasesTotalCycleTime()
    {
        var waypointsFast = new[]
        {
            new GCodeWaypointRequest("w1", "Start", "G00", new JointAngles(14, 28, 20, 34, -36, 14), 400, 0),
            new GCodeWaypointRequest("w2", "Laser On", "M03", new JointAngles(14, 28, 20, 34, -36, 14), 180, 0.4),
            new GCodeWaypointRequest("w3", "Weld", "G01", new JointAngles(34, 29, 16, 38, 42, 14), 320, 0)
        };
        var waypointsSlow = new[]
        {
            waypointsFast[0],
            waypointsFast[1],
            waypointsFast[2] with { FeedRateMmS = 45 }
        };

        var fastRes = GCodeProgramValidator.ValidateProgram(waypointsFast);
        var slowRes = GCodeProgramValidator.ValidateProgram(waypointsSlow);

        Assert.True(fastRes.SafeToExecute);
        Assert.True(slowRes.SafeToExecute);
        Assert.True(slowRes.TotalCycleTimeSec > fastRes.TotalCycleTimeSec);
        Assert.True(slowRes.LaserOnDurationSec > fastRes.LaserOnDurationSec);
    }

    [Theory]
    [InlineData(1.15, "A")]
    [InlineData(1.80, "A")]
    [InlineData(3.20, "B")]
    [InlineData(7.80, "C")]
    [InlineData(12.40, "D")]
    public void Iso10816_ClassifiesBroadbandVelocityZonesAccurately(double rmsMmS, string expectedZone)
    {
        Assert.Equal(expectedZone, VibrationDiagnosticsEngine.ClassifyIso10816Zone(rmsMmS));
    }

    [Theory]
    [InlineData(2, "off-peak", 1100)]
    [InlineData(23, "off-peak", 1100)]
    [InlineData(8, "normal", 1738)]
    [InlineData(10, "peak", 3171)]
    [InlineData(18, "peak", 3171)]
    public void EvnTariff_MapsVietnam3TierIndustrialHoursAndRates(int hour, string expectedTier, int expectedRate)
    {
        var tier = EvnTariffOptimizer.GetTariffTierForHour(hour);
        var rate = EvnTariffOptimizer.GetTariffRateVnd(tier);

        Assert.Equal(expectedTier, tier);
        Assert.Equal(expectedRate, rate);
    }

    [Fact]
    public void GCodeValidator_G00RapidMove_ForcesLaserOffInterlock()
    {
        var program = new[]
        {
            new GCodeWaypointRequest("w1", "Laser On", "M03", new JointAngles(14, 28, 20, 34, 0, 14), 180, 0.4),
            new GCodeWaypointRequest("w2", "Rapid Retract", "G00", new JointAngles(0, 4, 4, 24, 0, 75), 450, 0)
        };

        var res = GCodeProgramValidator.ValidateProgram(program);

        Assert.True(res.SafeToExecute);
        Assert.True(res.TcpPath[0].LaserActive);
        Assert.False(res.TcpPath[1].LaserActive);
    }

    [Fact]
    public void SpcQualityEngine_EightConsecutiveSameSide_TriggersWesternElectricRule2()
    {
        var batches = Enumerable.Range(1, 16)
            .Select(i =>
            {
                var mean = i <= 8 ? 24.998 : 25.002;
                return new SpcBatchInput(i, [mean - 0.004, mean - 0.002, mean, mean + 0.002, mean + 0.004]);
            })
            .ToList();

        var res = SpcQualityEngine.Analyze(new SpcAnalyzeRequest(25.000, 0.025, batches));
        var we2 = Assert.Single(res.Violations, v => v.RuleCode == "WE-2");
        Assert.True(we2.BatchNumbers.Count >= 8);
    }

    [Fact]
    public void SpcQualityEngine_SixMonotonicDecreasingMeans_TriggersNelsonRule3()
    {
        double[] means =
        [
            25.000, 25.001, 24.999, 25.000,
            25.004, 25.003, 25.002, 25.001, 25.000, 24.999,
            25.001, 24.999
        ];
        var batches = means.Select((m, idx) =>
            new SpcBatchInput(idx + 1, [m - 0.004, m - 0.002, m, m + 0.002, m + 0.004])).ToList();

        var res = SpcQualityEngine.Analyze(new SpcAnalyzeRequest(25.000, 0.025, batches));
        var nelson3 = Assert.Single(res.Violations, v => v.RuleCode == "NELSON-3");
        Assert.Equal([5, 6, 7, 8, 9, 10], nelson3.BatchNumbers);
    }

    [Fact]
    public void SpcQualityEngine_NormalTailProbability_MatchesStandardGaussianTable()
    {
        Assert.Equal(0.5, SpcQualityEngine.NormalUpperTail(0.0), tolerance: 1e-5);
        Assert.Equal(0.025, SpcQualityEngine.NormalUpperTail(1.96), tolerance: 1e-4);
        Assert.Equal(0.00135, SpcQualityEngine.NormalUpperTail(3.0), tolerance: 1e-5);
    }

    [Fact]
    public void LineBalancingEngine_SumOfEffectiveAndIdleTimes_MatchesBottleneckCeiling()
    {
        var req = new LineBalanceRequest(
        [
            new LineStationInput("cnc-milling", "CNC Milling", 52, 1),
            new LineStationInput("deburring", "Deburring", 28, 1),
            new LineStationInput("laser-marking", "Laser Marking", 18, 1),
            new LineStationInput("optical-qa", "Optical QA", 32, 1),
            new LineStationInput("agv-palletizing", "AGV Palletizing", 24, 1)
        ]);

        var res = LineBalancingEngine.Analyze(req);
        var sumEffPlusIdle = res.Stations.Sum(s => s.EffectiveCycleTimeSec + s.IdleTimeSec);
        Assert.Equal(res.Stations.Count * res.BottleneckCycleTimeSec, sumEffPlusIdle, 1);
    }
}
