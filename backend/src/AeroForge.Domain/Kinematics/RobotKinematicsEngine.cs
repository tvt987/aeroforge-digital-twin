namespace AeroForge.Domain.Kinematics;

public sealed record JointAngles(
    double J1,
    double J2,
    double J3,
    double J4,
    double J5,
    double Gripper = 75.0
);

public sealed record Point3DMm(double X, double Y, double Z);

public sealed record JointTorquesNm(
    double J1,
    double J2,
    double J3,
    double J4,
    double J5
);

public sealed record ForwardKinematicsResult(
    Point3DMm ShoulderMm,
    Point3DMm ElbowMm,
    Point3DMm WristMm,
    Point3DMm EndEffectorMm,
    double ClearanceZMm,
    double HorizontalReachMm,
    double TotalReachMm,
    bool WithinEnvelope,
    JointTorquesNm JointTorquesNm,
    int PeakLoadPct
);

public sealed record InverseKinematicsResult(
    JointAngles Angles,
    bool Reachable,
    bool Clamped,
    double PositionErrorMm,
    Point3DMm ComputedTipMm
);

public static class RobotGeometry
{
    public const double BaseHeightD1Mm = 480.0;
    public const double ShoulderOffsetA1Mm = 160.0;
    public const double UpperArmL2Mm = 760.0;
    public const double ForearmL3Mm = 640.0;
    public const double WristToolL4Mm = 240.0;
    public const double MaxPayloadKg = 60.0;

    public const double TableSafetyGuardZMm = 120.0;
    public const double InnerSingularityRadiusMm = 180.0;
    public const double MaxAllowedReachMm = UpperArmL2Mm + ForearmL3Mm + WristToolL4Mm + 1.0;

    public static readonly (double Min, double Max) J1Limits = (-170.0, 170.0);
    public static readonly (double Min, double Max) J2Limits = (-65.0, 85.0);
    public static readonly (double Min, double Max) J3Limits = (-120.0, 75.0);
    public static readonly (double Min, double Max) J4Limits = (-110.0, 110.0);
    public static readonly (double Min, double Max) J5Limits = (-180.0, 180.0);
    public static readonly (double Min, double Max) GripperLimits = (0.0, 100.0);

    public const double RatedTorqueJ1Nm = 420.0;
    public const double RatedTorqueJ2Nm = 580.0;
    public const double RatedTorqueJ3Nm = 340.0;
    public const double RatedTorqueJ4Nm = 120.0;
    public const double RatedTorqueJ5Nm = 65.0;

    public static readonly JointAngles HomeAngles = new(0, 0, 0, 0, 0, 75);
}

public static class RobotKinematicsEngine
{
    private const double Deg2Rad = Math.PI / 180.0;
    private const double Rad2Deg = 180.0 / Math.PI;

    public static double Clamp(double value, double min, double max)
    {
        if (!double.IsFinite(value)) return min;
        return Math.Min(max, Math.Max(min, value));
    }

    public static JointAngles ClampJointAngles(JointAngles raw) => new(
        Math.Round(Clamp(raw.J1, RobotGeometry.J1Limits.Min, RobotGeometry.J1Limits.Max), 2),
        Math.Round(Clamp(raw.J2, RobotGeometry.J2Limits.Min, RobotGeometry.J2Limits.Max), 2),
        Math.Round(Clamp(raw.J3, RobotGeometry.J3Limits.Min, RobotGeometry.J3Limits.Max), 2),
        Math.Round(Clamp(raw.J4, RobotGeometry.J4Limits.Min, RobotGeometry.J4Limits.Max), 2),
        Math.Round(Clamp(raw.J5, RobotGeometry.J5Limits.Min, RobotGeometry.J5Limits.Max), 2),
        Math.Round(Clamp(raw.Gripper, RobotGeometry.GripperLimits.Min, RobotGeometry.GripperLimits.Max), 0)
    );

    private static double RoundMm(double value) => Math.Round(value, 1);

    private static Point3DMm PolarTo3D(double r, double y, double q1Rad) => new(
        RoundMm(r * Math.Cos(q1Rad)),
        RoundMm(y),
        RoundMm(-r * Math.Sin(q1Rad))
    );

    /// <summary>
    /// Exact analytical Forward Kinematics for the AEROFORGE KR-60 6-axis CNC robotic arm.
    /// Aligns 1:1 with the Three.js Y-up right-handed viewport frame (ClearanceZMm = EndEffectorMm.Y).
    /// </summary>
    public static ForwardKinematicsResult ComputeForwardKinematics(
        JointAngles rawAngles,
        double payloadKg = 14.0)
    {
        var angles = ClampJointAngles(rawAngles);
        const double d1 = RobotGeometry.BaseHeightD1Mm;
        const double a1 = RobotGeometry.ShoulderOffsetA1Mm;
        const double l2 = RobotGeometry.UpperArmL2Mm;
        const double l3 = RobotGeometry.ForearmL3Mm;
        const double l4 = RobotGeometry.WristToolL4Mm;

        var q1 = angles.J1 * Deg2Rad;
        var theta2 = angles.J2 * Deg2Rad;
        var phi3 = theta2 + Math.PI / 2.0 + angles.J3 * Deg2Rad;
        var phi4 = phi3 + angles.J4 * Deg2Rad;

        var rShoulder = a1;
        var yShoulder = d1;

        var rElbow = rShoulder + l2 * Math.Sin(theta2);
        var yElbow = yShoulder + l2 * Math.Cos(theta2);

        var rWrist = rElbow + l3 * Math.Sin(phi3);
        var yWrist = yElbow + l3 * Math.Cos(phi3);

        var rTip = rWrist + l4 * Math.Sin(phi4);
        var yTip = yWrist + l4 * Math.Cos(phi4);

        var shoulder = PolarTo3D(rShoulder, yShoulder, q1);
        var elbow = PolarTo3D(rElbow, yElbow, q1);
        var wrist = PolarTo3D(rWrist, yWrist, q1);
        var tip = PolarTo3D(rTip, yTip, q1);

        var horizontalReach = RoundMm(Math.Sqrt(tip.X * tip.X + tip.Z * tip.Z));
        var totalReach = RoundMm(Math.Sqrt((rTip - a1) * (rTip - a1) + (yTip - d1) * (yTip - d1)));

        var withinEnvelope =
            tip.Y >= RobotGeometry.TableSafetyGuardZMm &&
            totalReach <= RobotGeometry.MaxAllowedReachMm &&
            horizontalReach >= RobotGeometry.InnerSingularityRadiusMm;

        const double g = 9.81;
        const double mUpper = 34.0;
        const double mForearm = 24.0;
        const double mWrist = 11.0;
        var mPayload = Clamp(payloadKg, 0.0, RobotGeometry.MaxPayloadKg);

        var leverUpperM = (rElbow - rShoulder) * 0.5 / 1000.0;
        var leverForearmFromShoulderM = ((rElbow + rWrist) * 0.5 - rShoulder) / 1000.0;
        var leverWristFromShoulderM = (rWrist - rShoulder) / 1000.0;
        var leverTipFromShoulderM = (rTip - rShoulder) / 1000.0;

        var leverForearmFromElbowM = (rWrist - rElbow) * 0.5 / 1000.0;
        var leverTipFromElbowM = (rTip - rElbow) / 1000.0;
        var leverTipFromWristM = (rTip - rWrist) / 1000.0;

        var torqueJ2 = Math.Abs(
            mUpper * g * leverUpperM +
            mForearm * g * leverForearmFromShoulderM +
            mWrist * g * leverWristFromShoulderM +
            mPayload * g * leverTipFromShoulderM);

        var torqueJ3 = Math.Abs(
            mForearm * g * leverForearmFromElbowM +
            mWrist * g * ((rWrist - rElbow) / 1000.0) +
            mPayload * g * leverTipFromElbowM);

        var torqueJ4 = Math.Abs((mWrist * 0.35 + mPayload) * g * leverTipFromWristM);
        var torqueJ1 = Math.Abs(18.0 + (mForearm + mPayload) * 0.45 * Math.Pow(horizontalReach / 1000.0, 1.5) * 11.0);
        var torqueJ5 = Math.Abs(4.2 + mPayload * 0.55 * (0.4 + Math.Abs(Math.Sin(angles.J5 * Deg2Rad)) * 0.6));

        var torques = new JointTorquesNm(
            Math.Round(torqueJ1, 1),
            Math.Round(torqueJ2, 1),
            Math.Round(torqueJ3, 1),
            Math.Round(torqueJ4, 1),
            Math.Round(torqueJ5, 1)
        );

        var peakPct = (int)Math.Round(Math.Min(100.0, Math.Max(
            Math.Max(torques.J1 / RobotGeometry.RatedTorqueJ1Nm * 100.0, torques.J2 / RobotGeometry.RatedTorqueJ2Nm * 100.0),
            Math.Max(
                Math.Max(torques.J3 / RobotGeometry.RatedTorqueJ3Nm * 100.0, torques.J4 / RobotGeometry.RatedTorqueJ4Nm * 100.0),
                torques.J5 / RobotGeometry.RatedTorqueJ5Nm * 100.0))));

        return new ForwardKinematicsResult(
            shoulder,
            elbow,
            wrist,
            tip,
            tip.Y,
            horizontalReach,
            totalReach,
            withinEnvelope,
            torques,
            peakPct
        );
    }

    public static InverseKinematicsResult SolveInverseKinematics(
        Point3DMm targetMm,
        double toolPitchDeg = 160.0,
        double j5Deg = 0.0,
        double gripper = 30.0)
    {
        const double d1 = RobotGeometry.BaseHeightD1Mm;
        const double a1 = RobotGeometry.ShoulderOffsetA1Mm;
        const double l2 = RobotGeometry.UpperArmL2Mm;
        const double l3 = RobotGeometry.ForearmL3Mm;
        const double l4 = RobotGeometry.WristToolL4Mm;

        var q1Rad = Math.Atan2(-targetMm.Z, targetMm.X);
        var j1Raw = q1Rad * Rad2Deg;
        var rTarget = Math.Sqrt(targetMm.X * targetMm.X + targetMm.Z * targetMm.Z);

        var phi4 = toolPitchDeg * Deg2Rad;
        var rWristDesired = rTarget - l4 * Math.Sin(phi4);
        var yWristDesired = targetMm.Y - l4 * Math.Cos(phi4);

        var dr = rWristDesired - a1;
        var dy = yWristDesired - d1;
        var dist = Math.Sqrt(dr * dr + dy * dy);

        var minReach = Math.Abs(l2 - l3) + 25.0;
        var maxReach = l2 + l3 - 10.0;

        var clamped = false;
        if (dist > maxReach)
        {
            var scale = maxReach / dist;
            dr *= scale;
            dy *= scale;
            dist = maxReach;
            clamped = true;
        }
        else if (dist < minReach)
        {
            if (dist < 1e-4)
            {
                dr = minReach;
                dy = 0;
            }
            else
            {
                var scale = minReach / dist;
                dr *= scale;
                dy *= scale;
            }
            dist = minReach;
            clamped = true;
        }

        var alpha = Math.Atan2(dr, dy);
        var cosGamma = Clamp((l2 * l2 + dist * dist - l3 * l3) / (2.0 * l2 * dist), -1.0, 1.0);
        var gamma = Math.Acos(cosGamma);
        var theta2 = alpha - gamma;

        var cosBeta = Clamp((l2 * l2 + l3 * l3 - dist * dist) / (2.0 * l2 * l3), -1.0, 1.0);
        var beta = Math.Acos(cosBeta);

        var j2Raw = theta2 * Rad2Deg;
        var j3Raw = 90.0 - beta * Rad2Deg;
        var phi3 = theta2 + Math.PI / 2.0 + j3Raw * Deg2Rad;
        var j4Raw = (phi4 - phi3) * Rad2Deg;

        var rawSolved = new JointAngles(j1Raw, j2Raw, j3Raw, j4Raw, j5Deg, gripper);
        var angles = ClampJointAngles(rawSolved);

        var hitLimit =
            Math.Abs(angles.J1 - j1Raw) > 0.5 ||
            Math.Abs(angles.J2 - j2Raw) > 0.5 ||
            Math.Abs(angles.J3 - j3Raw) > 0.5 ||
            Math.Abs(angles.J4 - j4Raw) > 0.5;

        var fkCheck = ComputeForwardKinematics(angles);
        var err = RoundMm(Math.Sqrt(
            Math.Pow(fkCheck.EndEffectorMm.X - targetMm.X, 2) +
            Math.Pow(fkCheck.EndEffectorMm.Y - targetMm.Y, 2) +
            Math.Pow(fkCheck.EndEffectorMm.Z - targetMm.Z, 2)));

        return new InverseKinematicsResult(
            angles,
            !clamped && !hitLimit && err <= 5.0,
            clamped || hitLimit,
            err,
            fkCheck.EndEffectorMm
        );
    }
}
