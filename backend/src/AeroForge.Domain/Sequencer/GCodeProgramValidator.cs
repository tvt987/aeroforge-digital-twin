using System.Globalization;
using System.Text.RegularExpressions;
using AeroForge.Domain.Kinematics;

namespace AeroForge.Domain.Sequencer;

public sealed record GCodeWaypointRequest(
    string Id,
    string Label,
    string Command,
    JointAngles Angles,
    double FeedRateMmS = 180.0,
    double DwellSec = 0.0
);

public sealed record ValidateProgramRequest(
    IReadOnlyList<GCodeWaypointRequest>? Waypoints = null,
    string? RawGCodeScript = null,
    double PayloadKg = 14.0
);

public sealed record SafetyViolation(
    int WaypointIndex,
    string WaypointId,
    string Code,
    string Severity,
    string Message,
    double MeasuredValue,
    double LimitValue
);

public sealed record ValidatedTcpPoint(
    int Index,
    string WaypointId,
    string Command,
    string Label,
    Point3DMm TcpMm,
    double ClearanceZMm,
    double SegmentDistanceMm,
    double SegmentDurationSec,
    bool LaserActive,
    bool IsSafe
);

public sealed record ValidateProgramResponse(
    bool Valid,
    bool SafeToExecute,
    double TotalCycleTimeSec,
    double TotalPathLengthMm,
    double LaserOnDurationSec,
    double MinClearanceZMm,
    IReadOnlyList<ValidatedTcpPoint> TcpPath,
    IReadOnlyList<SafetyViolation> Violations,
    string GCodeListing
);

public static partial class GCodeProgramValidator
{
    public const double RapidJointSpeedDegS = 95.0;
    public const double LinearServoCapDegS = 72.0;
    public const double AuxMCodeSwitchSec = 0.4;
    public const double MinFeedRateMmS = 20.0;
    public const double MaxFeedRateMmS = 800.0;

    private static readonly HashSet<string> SupportedCommands = new(StringComparer.OrdinalIgnoreCase)
    {
        "G00", "G01", "G04", "M03", "M05"
    };

    public static bool IsSupportedCommand(string? cmd) =>
        !string.IsNullOrWhiteSpace(cmd) && SupportedCommands.Contains(cmd.Trim());

    public static ValidateProgramResponse ValidateProgram(
        IReadOnlyList<GCodeWaypointRequest> waypoints,
        double payloadKg = 14.0)
    {
        if (waypoints.Count == 0)
        {
            return new ValidateProgramResponse(
                false,
                false,
                0,
                0,
                0,
                0,
                Array.Empty<ValidatedTcpPoint>(),
                new[]
                {
                    new SafetyViolation(0, "program", "EMPTY_PROGRAM", "error", "Program must contain at least one waypoint.", 0, 1)
                },
                "% O2026 (EMPTY)\nM30\n%"
            );
        }

        var violations = new List<SafetyViolation>();
        var tcpPath = new List<ValidatedTcpPoint>(waypoints.Count);
        var listingLines = new List<string>
        {
            "% O2026 (AEROFORGE KR-60 .NET 10 SCADA VALIDATOR)",
            "G21 G90 G17 (METRIC MM / ABSOLUTE / XY PLANE)"
        };

        var prevAngles = RobotGeometry.HomeAngles;
        var prevTcp = RobotKinematicsEngine.ComputeForwardKinematics(prevAngles, payloadKg).EndEffectorMm;
        double totalCycleSec = 0;
        double totalPathMm = 0;
        double laserOnSec = 0;
        double minClearanceZ = double.PositiveInfinity;
        bool laserActive = false;

        for (var i = 0; i < waypoints.Count; i++)
        {
            var wp = waypoints[i];
            var cmd = (wp.Command ?? string.Empty).Trim().ToUpperInvariant();
            var stepViolations = new List<SafetyViolation>();
            var blockTag = $"N{(i + 1) * 10}";

            if (!SupportedCommands.Contains(cmd))
            {
                stepViolations.Add(new SafetyViolation(
                    i, wp.Id, "UNSUPPORTED_COMMAND", "error",
                    $"{blockTag} unsupported CNC command '{wp.Command}'. Allowed: G00, G01, G04, M03, M05.",
                    0, 0));
            }

            ValidateAxisLimit(stepViolations, i, wp.Id, blockTag, "J1", wp.Angles.J1, RobotGeometry.J1Limits);
            ValidateAxisLimit(stepViolations, i, wp.Id, blockTag, "J2", wp.Angles.J2, RobotGeometry.J2Limits);
            ValidateAxisLimit(stepViolations, i, wp.Id, blockTag, "J3", wp.Angles.J3, RobotGeometry.J3Limits);
            ValidateAxisLimit(stepViolations, i, wp.Id, blockTag, "J4", wp.Angles.J4, RobotGeometry.J4Limits);
            ValidateAxisLimit(stepViolations, i, wp.Id, blockTag, "J5", wp.Angles.J5, RobotGeometry.J5Limits);
            ValidateAxisLimit(stepViolations, i, wp.Id, blockTag, "Gripper", wp.Angles.Gripper, RobotGeometry.GripperLimits);

            var fk = RobotKinematicsEngine.ComputeForwardKinematics(wp.Angles, payloadKg);
            minClearanceZ = Math.Min(minClearanceZ, fk.ClearanceZMm);

            if (fk.ClearanceZMm < RobotGeometry.TableSafetyGuardZMm)
            {
                stepViolations.Add(new SafetyViolation(
                    i, wp.Id, "FLOOR_COLLISION", "error",
                    $"{blockTag} table collision guard tripped: Z={fk.ClearanceZMm:F1}mm < {RobotGeometry.TableSafetyGuardZMm:F0}mm floor safety guard.",
                    fk.ClearanceZMm, RobotGeometry.TableSafetyGuardZMm));
            }

            if (fk.HorizontalReachMm < RobotGeometry.InnerSingularityRadiusMm)
            {
                stepViolations.Add(new SafetyViolation(
                    i, wp.Id, "INNER_SINGULARITY", "error",
                    $"{blockTag} enters pedestal singularity zone: R={fk.HorizontalReachMm:F1}mm < {RobotGeometry.InnerSingularityRadiusMm:F0}mm.",
                    fk.HorizontalReachMm, RobotGeometry.InnerSingularityRadiusMm));
            }

            if (fk.TotalReachMm > RobotGeometry.MaxAllowedReachMm)
            {
                stepViolations.Add(new SafetyViolation(
                    i, wp.Id, "REACH_EXCEEDED", "error",
                    $"{blockTag} exceeds spherical reach: {fk.TotalReachMm:F1}mm > {RobotGeometry.MaxAllowedReachMm:F0}mm.",
                    fk.TotalReachMm, RobotGeometry.MaxAllowedReachMm));
            }

            if (cmd == "G01" && (!double.IsFinite(wp.FeedRateMmS) || wp.FeedRateMmS < MinFeedRateMmS || wp.FeedRateMmS > MaxFeedRateMmS))
            {
                stepViolations.Add(new SafetyViolation(
                    i, wp.Id, "INVALID_FEED", "error",
                    $"{blockTag} G01 feed {wp.FeedRateMmS:F1} mm/s outside [{MinFeedRateMmS}, {MaxFeedRateMmS}] mm/s.",
                    wp.FeedRateMmS, wp.FeedRateMmS < MinFeedRateMmS ? MinFeedRateMmS : MaxFeedRateMmS));
            }

            violations.AddRange(stepViolations);

            if (cmd == "M03") laserActive = true;
            else if (cmd is "M05" or "G00") laserActive = false;

            var clampedAngles = RobotKinematicsEngine.ClampJointAngles(wp.Angles);
            var segDistMm = i == 0 ? 0.0 : Math.Round(Distance3D(prevTcp, fk.EndEffectorMm), 1);
            var maxJointDelta = i == 0 ? 0.0 : MaxJointDelta(prevAngles, clampedAngles);

            double durationSec;
            if (cmd == "G04")
            {
                var moveSec = maxJointDelta > 0.1 ? maxJointDelta / RapidJointSpeedDegS : 0.0;
                durationSec = Math.Max(0.25, moveSec + Math.Max(0.2, wp.DwellSec));
            }
            else if (cmd is "M03" or "M05")
            {
                var moveSec = maxJointDelta > 0.1 ? maxJointDelta / RapidJointSpeedDegS : 0.0;
                durationSec = Math.Max(AuxMCodeSwitchSec, moveSec + AuxMCodeSwitchSec);
            }
            else if (cmd == "G01")
            {
                var safeFeed = RobotKinematicsEngine.Clamp(wp.FeedRateMmS, MinFeedRateMmS, MaxFeedRateMmS);
                durationSec = Math.Max(0.45, Math.Max(segDistMm / safeFeed, maxJointDelta / LinearServoCapDegS));
            }
            else
            {
                durationSec = i == 0 ? 0.5 : Math.Max(0.45, maxJointDelta / RapidJointSpeedDegS);
            }

            durationSec = Math.Round(durationSec, 2);
            totalCycleSec = Math.Round(totalCycleSec + durationSec, 2);
            totalPathMm += segDistMm;
            if (laserActive && cmd == "G01")
            {
                laserOnSec = Math.Round(laserOnSec + durationSec, 2);
            }

            var isLaserOnSeg = laserActive && cmd is "G01" or "M03";
            tcpPath.Add(new ValidatedTcpPoint(
                i,
                wp.Id,
                cmd,
                wp.Label,
                fk.EndEffectorMm,
                fk.ClearanceZMm,
                segDistMm,
                durationSec,
                isLaserOnSeg,
                stepViolations.Count == 0
            ));

            var note = string.IsNullOrWhiteSpace(wp.Label) ? string.Empty : $" ({wp.Label.ToUpperInvariant()})";
            var line = cmd switch
            {
                "M03" => $"{blockTag} M03 S1800{note}",
                "M05" => $"{blockTag} M05{note}",
                "G04" => $"{blockTag} G04 P{Math.Max(0.1, wp.DwellSec).ToString("F2", CultureInfo.InvariantCulture)}{note}",
                "G01" => $"{blockTag} G01 X{fk.EndEffectorMm.X.ToString("F1", CultureInfo.InvariantCulture)} Y{fk.EndEffectorMm.Z.ToString("F1", CultureInfo.InvariantCulture)} Z{fk.ClearanceZMm.ToString("F1", CultureInfo.InvariantCulture)} F{Math.Round(wp.FeedRateMmS)}{note}",
                _ => $"{blockTag} G00 X{fk.EndEffectorMm.X.ToString("F1", CultureInfo.InvariantCulture)} Y{fk.EndEffectorMm.Z.ToString("F1", CultureInfo.InvariantCulture)} Z{fk.ClearanceZMm.ToString("F1", CultureInfo.InvariantCulture)}{note}"
            };
            listingLines.Add(line);

            prevAngles = clampedAngles;
            prevTcp = fk.EndEffectorMm;
        }

        listingLines.Add("M30 (END PROGRAM)");
        listingLines.Add("%");

        var hasError = violations.Any(v => v.Severity == "error");
        return new ValidateProgramResponse(
            !hasError,
            !hasError,
            Math.Round(totalCycleSec, 2),
            Math.Round(totalPathMm, 1),
            Math.Round(laserOnSec, 2),
            double.IsFinite(minClearanceZ) ? Math.Round(minClearanceZ, 1) : 0,
            tcpPath,
            violations,
            string.Join('\n', listingLines)
        );
    }

    public static IReadOnlyList<GCodeWaypointRequest> ParseRawGCodeScript(string script)
    {
        var lines = script.Split(new[] { "\r\n", "\n" }, StringSplitOptions.RemoveEmptyEntries);
        var result = new List<GCodeWaypointRequest>();
        var lastAngles = RobotGeometry.HomeAngles;
        double lastFeed = 180.0;

        foreach (var rawLine in lines)
        {
            var trimmed = rawLine.Trim();
            if (string.IsNullOrEmpty(trimmed) || trimmed.StartsWith('%') || trimmed.StartsWith(';'))
                continue;

            var commentMatch = CommentRegex().Match(trimmed);
            var comment = commentMatch.Success ? commentMatch.Groups[1].Value.Trim() : string.Empty;
            var cleaned = CommentRegex().Replace(trimmed, string.Empty).Trim().ToUpperInvariant();
            if (string.IsNullOrEmpty(cleaned)) continue;

            var cmdMatch = CommandRegex().Match(cleaned);
            if (!cmdMatch.Success) continue;
            var cmd = cmdMatch.Groups[1].Value;

            var feed = ReadToken(cleaned, "F");
            if (feed.HasValue) lastFeed = feed.Value;
            var dwellP = ReadToken(cleaned, "P");

            var j1 = ReadToken(cleaned, "J1");
            var j2 = ReadToken(cleaned, "J2");
            var j3 = ReadToken(cleaned, "J3");
            var j4 = ReadToken(cleaned, "J4");
            var j5 = ReadToken(cleaned, "J5");

            var x = ReadToken(cleaned, "X");
            var yCnc = ReadToken(cleaned, "Y");
            var zHeight = ReadToken(cleaned, "Z");

            var nextAngles = lastAngles;
            if (j1.HasValue || j2.HasValue || j3.HasValue || j4.HasValue || j5.HasValue)
            {
                nextAngles = new JointAngles(
                    j1 ?? lastAngles.J1,
                    j2 ?? lastAngles.J2,
                    j3 ?? lastAngles.J3,
                    j4 ?? lastAngles.J4,
                    j5 ?? lastAngles.J5,
                    lastAngles.Gripper
                );
            }
            else if (x.HasValue || yCnc.HasValue || zHeight.HasValue)
            {
                var prevFk = RobotKinematicsEngine.ComputeForwardKinematics(lastAngles).EndEffectorMm;
                var target = new Point3DMm(
                    x ?? prevFk.X,
                    zHeight ?? prevFk.Y,
                    yCnc ?? prevFk.Z
                );
                nextAngles = RobotKinematicsEngine.SolveInverseKinematics(target, 160.0, lastAngles.J5, lastAngles.Gripper).Angles;
            }

            result.Add(new GCodeWaypointRequest(
                $"wp-script-{result.Count + 1}",
                string.IsNullOrEmpty(comment) ? $"{cmd} Step {result.Count + 1}" : comment,
                cmd,
                nextAngles,
                lastFeed,
                cmd == "G04" ? (dwellP ?? 1.2) : cmd is "M03" or "M05" ? AuxMCodeSwitchSec : 0.0
            ));

            lastAngles = RobotKinematicsEngine.ClampJointAngles(nextAngles);
        }

        return result;
    }

    private static void ValidateAxisLimit(
        List<SafetyViolation> target,
        int index,
        string waypointId,
        string blockTag,
        string axis,
        double value,
        (double Min, double Max) limits)
    {
        if (!double.IsFinite(value) || value < limits.Min || value > limits.Max)
        {
            var limit = value < limits.Min ? limits.Min : limits.Max;
            target.Add(new SafetyViolation(
                index,
                waypointId,
                "JOINT_LIMIT",
                "error",
                $"{blockTag} axis {axis}={value:F1} exceeds limits [{limits.Min}, {limits.Max}].",
                Math.Round(value, 1),
                limit
            ));
        }
    }

    private static double Distance3D(Point3DMm a, Point3DMm b) =>
        Math.Sqrt(Math.Pow(b.X - a.X, 2) + Math.Pow(b.Y - a.Y, 2) + Math.Pow(b.Z - a.Z, 2));

    private static double MaxJointDelta(JointAngles a, JointAngles b) =>
        Math.Max(
            Math.Max(Math.Abs(b.J1 - a.J1), Math.Abs(b.J2 - a.J2)),
            Math.Max(Math.Abs(b.J3 - a.J3), Math.Max(Math.Abs(b.J4 - a.J4), Math.Abs(b.J5 - a.J5))));

    private static double? ReadToken(string line, string token)
    {
        var match = Regex.Match(line, $@"\b{token}(-?\d+(?:\.\d+)?)");
        if (!match.Success) return null;
        return double.TryParse(match.Groups[1].Value, NumberStyles.Float, CultureInfo.InvariantCulture, out var val)
            ? val
            : null;
    }

    [GeneratedRegex(@"\(([^)]*)\)")]
    private static partial Regex CommentRegex();

    [GeneratedRegex(@"\b(G00|G01|G04|M03|M05)\b")]
    private static partial Regex CommandRegex();
}
