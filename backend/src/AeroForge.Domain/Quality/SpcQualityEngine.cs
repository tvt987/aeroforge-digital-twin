namespace AeroForge.Domain.Quality;

public sealed record SpcBatchInput(
    int BatchNumber,
    IReadOnlyList<double> Samples
);

public sealed record SpcAnalyzeRequest(
    double TargetMm,
    double ToleranceMm,
    IReadOnlyList<SpcBatchInput> Batches,
    string? PartNumber = null
);

public sealed record SpcRuleViolation(
    string RuleCode,
    string RuleName,
    string Severity,
    IReadOnlyList<int> BatchNumbers,
    string Description
);

public sealed record SpcBatchSummary(
    int BatchNumber,
    double XBarMm,
    double RangeMm,
    bool OutOfControl,
    IReadOnlyList<string> ViolatedRules
);

public sealed record SpcAnalyzeResponse(
    string PartNumber,
    double TargetMm,
    double ToleranceMm,
    double UslMm,
    double LslMm,
    int BatchCount,
    int SubgroupSize,
    double GrandMeanMm,
    double AverageRangeMm,
    double SigmaWithinMm,
    double SigmaOverallMm,
    double UclXMm,
    double LclXMm,
    double UclRMm,
    double LclRMm,
    double Cp,
    double Cpk,
    double Pp,
    double Ppk,
    double SigmaLevel,
    double ExpectedDpmo,
    double YieldPct,
    bool InControl,
    string CapabilityStatus,
    double RecommendedOffsetMm,
    string RecommendedGCodeOffset,
    IReadOnlyList<SpcRuleViolation> Violations,
    IReadOnlyList<SpcBatchSummary> Batches
);

public static class SpcQualityEngine
{
    private readonly record struct SubgroupFactors(double A2, double D3, double D4, double D2);

    private static readonly IReadOnlyDictionary<int, SubgroupFactors> FactorsBySubgroupSize =
        new Dictionary<int, SubgroupFactors>
        {
            [2] = new(1.880, 0.000, 3.267, 1.128),
            [3] = new(1.023, 0.000, 2.574, 1.693),
            [4] = new(0.729, 0.000, 2.282, 2.059),
            [5] = new(0.577, 0.000, 2.114, 2.326),
            [6] = new(0.483, 0.000, 2.004, 2.534),
            [7] = new(0.419, 0.076, 1.924, 2.704),
            [8] = new(0.373, 0.136, 1.864, 2.847),
            [9] = new(0.337, 0.184, 1.816, 2.970),
            [10] = new(0.308, 0.223, 1.777, 3.078)
        };

    public static bool IsSupportedSubgroupSize(int n) => FactorsBySubgroupSize.ContainsKey(n);

    /// <summary>
    /// Complementary error function erfc(x) via Abramowitz &amp; Stegun 7.1.26 (&lt; 1.5e-7 accuracy).
    /// </summary>
    public static double ErfcApprox(double x)
    {
        var absX = Math.Abs(x);
        var t = 1.0 / (1.0 + 0.3275911 * absX);
        var poly = t * (0.254829592 +
                        t * (-0.284496736 +
                             t * (1.421413741 +
                                  t * (-1.453152027 +
                                       t * 1.061405429))));
        var res = poly * Math.Exp(-absX * absX);
        return x >= 0.0 ? res : 2.0 - res;
    }

    public static double NormalUpperTail(double z) => 0.5 * ErfcApprox(z / Math.Sqrt(2.0));

    public static SpcAnalyzeResponse Analyze(SpcAnalyzeRequest request)
    {
        ArgumentNullException.ThrowIfNull(request);
        if (request.Batches is null || request.Batches.Count < 2)
        {
            throw new ArgumentException("At least 2 production batches are required for SPC analysis.");
        }

        if (!double.IsFinite(request.TargetMm))
        {
            throw new ArgumentException("TargetMm must be a finite number.");
        }

        if (!double.IsFinite(request.ToleranceMm) || request.ToleranceMm <= 0.0)
        {
            throw new ArgumentException("ToleranceMm must be a positive finite number.");
        }

        var subgroupSize = request.Batches[0].Samples.Count;
        if (!FactorsBySubgroupSize.TryGetValue(subgroupSize, out var factors))
        {
            throw new ArgumentException($"Unsupported subgroup size n={subgroupSize}. Supported range: 2..10.");
        }

        var partNumber = string.IsNullOrWhiteSpace(request.PartNumber)
            ? "AF-HSG-2500-A1"
            : request.PartNumber.Trim();

        var usl = request.TargetMm + request.ToleranceMm;
        var lsl = request.TargetMm - request.ToleranceMm;

        var rawPoints = new List<(int BatchNumber, double XBar, double Range, IReadOnlyList<double> Samples)>(request.Batches.Count);
        var allSamples = new List<double>(request.Batches.Count * subgroupSize);

        foreach (var batch in request.Batches)
        {
            if (batch.Samples is null || batch.Samples.Count != subgroupSize)
            {
                throw new ArgumentException(
                    $"Batch {batch.BatchNumber} has {batch.Samples?.Count ?? 0} samples; expected n={subgroupSize}.");
            }

            double sum = 0.0;
            var minVal = double.PositiveInfinity;
            var maxVal = double.NegativeInfinity;

            foreach (var sample in batch.Samples)
            {
                if (!double.IsFinite(sample))
                {
                    throw new ArgumentException($"Batch {batch.BatchNumber} contains a non-finite measurement.");
                }

                sum += sample;
                if (sample < minVal) minVal = sample;
                if (sample > maxVal) maxVal = sample;
                allSamples.Add(sample);
            }

            rawPoints.Add((batch.BatchNumber, sum / subgroupSize, maxVal - minVal, batch.Samples));
        }

        var grandMean = rawPoints.Average(p => p.XBar);
        var averageRange = rawPoints.Average(p => p.Range);
        var sigmaWithin = Math.Max(1e-6, averageRange / factors.D2);

        var varianceOverall = allSamples.Sum(v => (v - grandMean) * (v - grandMean)) /
                              Math.Max(1, allSamples.Count - 1);
        var sigmaOverall = Math.Max(1e-6, Math.Sqrt(varianceOverall));

        var uclX = grandMean + factors.A2 * averageRange;
        var lclX = grandMean - factors.A2 * averageRange;
        var uclR = factors.D4 * averageRange;
        var lclR = factors.D3 * averageRange;

        var cp = (usl - lsl) / (6.0 * sigmaWithin);
        var cpk = Math.Min((usl - grandMean) / (3.0 * sigmaWithin), (grandMean - lsl) / (3.0 * sigmaWithin));
        var pp = (usl - lsl) / (6.0 * sigmaOverall);
        var ppk = Math.Min((usl - grandMean) / (3.0 * sigmaOverall), (grandMean - lsl) / (3.0 * sigmaOverall));

        var sigmaLevel = Math.Clamp(3.0 * cpk, 0.0, 6.0);
        var defectProb = Math.Clamp(
            NormalUpperTail((usl - grandMean) / sigmaWithin) + NormalUpperTail((grandMean - lsl) / sigmaWithin),
            0.0,
            1.0);
        var expectedDpmo = Math.Round(defectProb * 1_000_000.0, 1);
        var yieldPct = Math.Round((1.0 - defectProb) * 100.0, 4);

        var violatedByIndex = Enumerable.Range(0, rawPoints.Count).Select(_ => new HashSet<string>()).ToArray();
        var violations = new List<SpcRuleViolation>();

        // Western Electric Rule 1: 1+ points beyond +/- 3 sigma (UCL_X / LCL_X / UCL_R)
        var we1Batches = new List<int>();
        for (var i = 0; i < rawPoints.Count; i++)
        {
            var pt = rawPoints[i];
            if (pt.XBar > uclX || pt.XBar < lclX || pt.Range > uclR)
            {
                we1Batches.Add(pt.BatchNumber);
                violatedByIndex[i].Add("WE-1");
            }
        }

        if (we1Batches.Count > 0)
        {
            violations.Add(new SpcRuleViolation(
                "WE-1",
                "Western Electric Rule 1 (> 3 Sigma Limit)",
                "critical",
                we1Batches,
                $"{we1Batches.Count} batch(es) exceeded X-Bar/R 3-sigma limits (UCL {uclX:F4} mm / LCL {lclX:F4} mm)."));
        }

        // Western Electric Rule 2: 8+ consecutive points on the same side of CL (grandMean)
        var we2Set = new SortedSet<int>();
        var runSide = 0;
        var runStart = 0;
        for (var i = 0; i <= rawPoints.Count; i++)
        {
            var side = i < rawPoints.Count
                ? rawPoints[i].XBar > grandMean ? 1 : rawPoints[i].XBar < grandMean ? -1 : 0
                : 0;
            if (side != 0 && side == runSide)
            {
                continue;
            }

            var runLen = i - runStart;
            if (runSide != 0 && runLen >= 8)
            {
                for (var k = runStart; k < i; k++)
                {
                    we2Set.Add(rawPoints[k].BatchNumber);
                    violatedByIndex[k].Add("WE-2");
                }
            }

            runSide = side;
            runStart = i;
        }

        if (we2Set.Count > 0)
        {
            var we2List = we2Set.ToList();
            violations.Add(new SpcRuleViolation(
                "WE-2",
                "Western Electric Rule 2 (8+ Same Side of CL)",
                "warning",
                we2List,
                $"Sustained mean shift detected across {we2List.Count} batches on one side of grand mean ({grandMean:F4} mm)."));
        }

        // Nelson Rule 3: 6+ consecutive points monotonically increasing or decreasing (tool-wear drift)
        var nelson3Set = new SortedSet<int>();
        var trendDir = 0;
        var trendStart = 0;
        for (var i = 1; i <= rawPoints.Count; i++)
        {
            var dir = i < rawPoints.Count
                ? rawPoints[i].XBar > rawPoints[i - 1].XBar + 1e-6
                    ? 1
                    : rawPoints[i].XBar < rawPoints[i - 1].XBar - 1e-6
                        ? -1
                        : 0
                : 0;

            if (dir != 0 && dir == trendDir)
            {
                continue;
            }

            var streak = i - trendStart;
            if (trendDir != 0 && streak >= 6)
            {
                for (var k = trendStart; k < i; k++)
                {
                    nelson3Set.Add(rawPoints[k].BatchNumber);
                    violatedByIndex[k].Add("NELSON-3");
                }
            }

            trendDir = dir;
            trendStart = dir != 0 ? i - 1 : i;
        }

        if (nelson3Set.Count > 0)
        {
            var n3List = nelson3Set.ToList();
            violations.Add(new SpcRuleViolation(
                "NELSON-3",
                "Nelson Rule 3 (6+ Point Monotonic Tool-Wear Drift)",
                "critical",
                n3List,
                $"Monotonic dimensional trend detected across batches #{n3List[0]}..#{n3List[^1]} indicating progressive tool wear."));
        }

        var batchSummaries = rawPoints.Select((pt, idx) =>
        {
            var rules = violatedByIndex[idx].OrderBy(r => r, StringComparer.Ordinal).ToList();
            return new SpcBatchSummary(
                pt.BatchNumber,
                Math.Round(pt.XBar, 5),
                Math.Round(pt.Range, 5),
                rules.Count > 0,
                rules);
        }).ToList();

        var capabilityStatus = cpk >= 1.67
            ? "world-class"
            : cpk >= 1.33
                ? "capable"
                : cpk >= 1.0
                    ? "marginal"
                    : "incapable";

        var recommendedOffset = Math.Round(request.TargetMm - grandMean, 4);
        var sign = recommendedOffset >= 0.0 ? "+" : "";
        var gcodeOffset = $"G10 L10 P01 R{sign}{recommendedOffset:F4}";

        return new SpcAnalyzeResponse(
            partNumber,
            Math.Round(request.TargetMm, 4),
            Math.Round(request.ToleranceMm, 4),
            Math.Round(usl, 4),
            Math.Round(lsl, 4),
            request.Batches.Count,
            subgroupSize,
            Math.Round(grandMean, 5),
            Math.Round(averageRange, 5),
            Math.Round(sigmaWithin, 5),
            Math.Round(sigmaOverall, 5),
            Math.Round(uclX, 5),
            Math.Round(lclX, 5),
            Math.Round(uclR, 5),
            Math.Round(lclR, 5),
            Math.Round(cp, 2),
            Math.Round(cpk, 2),
            Math.Round(pp, 2),
            Math.Round(ppk, 2),
            Math.Round(sigmaLevel, 2),
            expectedDpmo,
            yieldPct,
            violations.Count == 0,
            capabilityStatus,
            recommendedOffset,
            gcodeOffset,
            violations,
            batchSummaries);
    }
}
