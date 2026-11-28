using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using AeroForge.Domain.Energy;
using AeroForge.Domain.Reliability;
using Microsoft.AspNetCore.Mvc.Testing;

namespace AeroForge.Api.Tests;

public sealed class ReliabilityEnergyV4Tests : IClassFixture<WebApplicationFactory<Program>>
{
    private readonly HttpClient _client;
    private static readonly JsonSerializerOptions JsonOpts = new(JsonSerializerDefaults.Web);

    public ReliabilityEnergyV4Tests(WebApplicationFactory<Program> factory)
    {
        _client = factory.CreateClient();
    }

    // =========================================================================
    // PART 1 — WEIBULL ASSET SURVIVAL & OPTIMAL PM INTERVAL DOMAIN + API TESTS
    // =========================================================================

    [Fact]
    public void WeibullEngine_ReliabilityBoundaries_MatchesR0Equals1AndREtaEqualsInvE()
    {
        foreach (var beta in new[] { 1.0, 1.8, 2.6, 3.4, 4.0 })
        {
            Assert.Equal(1.0, WeibullMaintenanceEngine.WeibullReliability(0.0, 9000.0, beta), precision: 10);
            Assert.Equal(Math.Exp(-1.0), WeibullMaintenanceEngine.WeibullReliability(9000.0, 9000.0, beta), precision: 10);
        }
    }

    [Fact]
    public void WeibullEngine_HazardRate_ConstantAtBeta1AndStrictlyIncreasingForWearOutBetaGt1()
    {
        var h1a = WeibullMaintenanceEngine.WeibullHazardRate(1000.0, 10000.0, 1.0);
        var h1b = WeibullMaintenanceEngine.WeibullHazardRate(7000.0, 10000.0, 1.0);
        Assert.Equal(0.0001, h1a, precision: 10);
        Assert.Equal(h1a, h1b, precision: 10);

        var prev = WeibullMaintenanceEngine.WeibullHazardRate(500.0, 9000.0, 2.6);
        foreach (var t in new[] { 2000.0, 4500.0, 8000.0, 12000.0 })
        {
            var curr = WeibullMaintenanceEngine.WeibullHazardRate(t, 9000.0, 2.6);
            Assert.True(curr > prev);
            prev = curr;
        }
    }

    [Fact]
    public void WeibullEngine_ConditionalMedianRul_SatisfiesExactHalfSurvivalRatio()
    {
        const double eta = 9000.0;
        const double beta = 2.6;

        foreach (var t0 in new[] { 0.0, 1500.0, 3200.0, 7500.0 })
        {
            var rul = WeibullMaintenanceEngine.WeibullConditionalMedianRul(t0, eta, beta);
            var ratio = WeibullMaintenanceEngine.WeibullReliability(t0 + rul, eta, beta) /
                        WeibullMaintenanceEngine.WeibullReliability(t0, eta, beta);
            Assert.Equal(0.5, ratio, precision: 8);
        }
    }

    [Fact]
    public void WeibullEngine_MtbfGammaLanczos_MatchesExactAnalyticalIdentities()
    {
        Assert.Equal(10000.0, WeibullMaintenanceEngine.WeibullMtbfHours(10000.0, 1.0), precision: 5);
        Assert.Equal(10000.0 * Math.Sqrt(Math.PI) / 2.0, WeibullMaintenanceEngine.WeibullMtbfHours(10000.0, 2.0), precision: 4);
    }

    [Fact]
    public void WeibullEngine_OptimalPmInterval_StrictlyMinimizesExpectedCostPerOperatingHour()
    {
        var req = new WeibullMaintenanceRequest(
            AssetId: "cnc-spindle-bearing",
            OperatingHours: 3200,
            BetaShape: 2.6,
            EtaScaleHours: 9000,
            MttrHours: 8.0,
            UnplannedDowntimeCostPerHrUsd: 1850,
            PlannedPmCostUsd: 1800);

        var res = WeibullMaintenanceEngine.Analyze(req);

        Assert.True(res.PmOptimizationBeneficial);
        Assert.True(res.OptimalCostPerHrUsd < res.ReactiveCostPerHrUsd);
        Assert.InRange(res.OptimalPmIntervalHours, 1500, 8500);

        var optCost = WeibullMaintenanceEngine.ExpectedAgeReplacementCostPerHr(
            res.OptimalPmIntervalHours,
            req.EtaScaleHours,
            req.BetaShape,
            req.PlannedPmCostUsd,
            res.UnplannedFailureCostUsd);

        foreach (var mult in new[] { 0.55, 0.80, 1.25, 1.65 })
        {
            var otherCost = WeibullMaintenanceEngine.ExpectedAgeReplacementCostPerHr(
                res.OptimalPmIntervalHours * mult,
                req.EtaScaleHours,
                req.BetaShape,
                req.PlannedPmCostUsd,
                res.UnplannedFailureCostUsd);
            Assert.True(otherCost >= optCost - 1e-4);
        }
    }

    [Fact]
    public void WeibullEngine_ExponentialBeta1_ReportsRunToFailureOptimalWithZeroPmSavings()
    {
        var res = WeibullMaintenanceEngine.Analyze(new WeibullMaintenanceRequest(
            AssetId: "optical-qa-laser",
            OperatingHours: 4000,
            BetaShape: 1.0,
            EtaScaleHours: 16000,
            MttrHours: 6.0,
            UnplannedDowntimeCostPerHrUsd: 1500,
            PlannedPmCostUsd: 1650));

        Assert.False(res.PmOptimizationBeneficial);
        Assert.Equal(0L, res.AnnualAvoidedDowntimeSavingsUsd);
        Assert.Equal(0L, res.AnnualAvoidedDowntimeSavingsVnd);
        Assert.Equal(res.ReactiveCostPerHrUsd, res.OptimalCostPerHrUsd, precision: 3);
    }

    [Fact]
    public async Task WeibullPmEndpoint_ValidAssetPayload_ReturnsDualCurveAndUsdVndSavingsParity()
    {
        var req = new WeibullMaintenanceRequest(
            AssetId: "hydraulic-servo-press",
            OperatingHours: 2600,
            BetaShape: 3.1,
            EtaScaleHours: 7200,
            MttrHours: 12.0,
            UnplannedDowntimeCostPerHrUsd: 2600,
            PlannedPmCostUsd: 2400);

        var res = await _client.PostAsJsonAsync("/api/v1/reliability/weibull-pm", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<WeibullMaintenanceResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal("hydraulic-servo-press", body.AssetId);
        Assert.Equal(61, body.Curve.Count);
        Assert.Equal(100.0, body.Curve[0].SurvivalPct, precision: 2);
        Assert.True(body.PmOptimizationBeneficial);
        Assert.True(body.AnnualAvoidedDowntimeSavingsUsd > 5_000);
        Assert.Equal(body.AnnualAvoidedDowntimeSavingsUsd * 25_400L, body.AnnualAvoidedDowntimeSavingsVnd);
        Assert.True(body.AvoidedDowntimeHoursPerYear > 0);
    }

    [Fact]
    public async Task WeibullPmEndpoint_InvalidBetaOrEta_Returns400ProblemDetails()
    {
        var badBeta = await _client.PostAsJsonAsync(
            "/api/v1/reliability/weibull-pm",
            new WeibullMaintenanceRequest(BetaShape: 0.4));
        Assert.Equal(HttpStatusCode.BadRequest, badBeta.StatusCode);

        var badEta = await _client.PostAsJsonAsync(
            "/api/v1/reliability/weibull-pm",
            new WeibullMaintenanceRequest(EtaScaleHours: 100));
        Assert.Equal(HttpStatusCode.BadRequest, badEta.StatusCode);
    }

    // =========================================================================
    // PART 2 — ISO 50001 EVN 3-TIER TARIFF & BESS PEAK-SHAVING OPTIMIZER TESTS
    // =========================================================================

    [Theory]
    [InlineData(0, "off-peak", 1146)]
    [InlineData(3, "off-peak", 1146)]
    [InlineData(22, "off-peak", 1146)]
    [InlineData(10, "super-peak", 3171)]
    [InlineData(11, "super-peak", 3171)]
    [InlineData(17, "super-peak", 3171)]
    [InlineData(19, "super-peak", 3171)]
    [InlineData(8, "normal", 1738)]
    [InlineData(14, "normal", 1738)]
    public void Iso50001Bess_TariffSchedule_MapsOfficialEvnRatesAccurately(int hour, string expectedTier, int expectedRate)
    {
        var tier = Iso50001BessOptimizer.GetTariffTierForHour(hour);
        var rate = Iso50001BessOptimizer.GetTariffRateVnd(tier);

        Assert.Equal(expectedTier, tier);
        Assert.Equal(expectedRate, rate);
    }

    [Fact]
    public async Task BessOptimizeEndpoint_DefaultFactory_Conserves24HourEnergyAndEnforcesSocBounds()
    {
        var req = new Iso50001BessOptimizeRequest(
            FactoryPeakLoadKw: 850,
            RooftopSolarKwp: 500,
            BessCapacityKwh: 800,
            RoundTripEfficiencyPct: 92);

        var res = await _client.PostAsJsonAsync("/api/v1/energy/bess-optimize", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<Iso50001BessOptimizeResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal(24, body.Hourly.Count);
        Assert.True(body.EnergyBalanceResidualKwh < 0.01);
        Assert.InRange(body.MinSocPct, 10.0, 100.0);
        Assert.InRange(body.MaxSocPct, 10.0, 100.0);
        Assert.True(Math.Abs(body.DeltaStoredEnergyKwh) < 1.0);

        foreach (var h in body.Hourly)
        {
            Assert.InRange(h.SocStartPct, 9.99, 100.01);
            Assert.InRange(h.SocEndPct, 9.99, 100.01);
            var supply = h.NetGridImportKw + h.SolarGenKw + h.BessDischargeKw;
            var demand = h.FactoryLoadKw + h.BessChargeKw + h.SolarCurtailedKw;
            Assert.True(Math.Abs(supply - demand) < 0.05);
        }
    }

    [Fact]
    public async Task BessOptimizeEndpoint_DispatchDiscipline_ChargesOffPeakOrSolarSurplusAndDischargesSuperPeakOnly()
    {
        var req = new Iso50001BessOptimizeRequest(
            FactoryPeakLoadKw: 700,
            RooftopSolarKwp: 900,
            BessCapacityKwh: 1000,
            RoundTripEfficiencyPct: 92);

        var res = await _client.PostAsJsonAsync("/api/v1/energy/bess-optimize", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<Iso50001BessOptimizeResponse>(JsonOpts);
        Assert.NotNull(body);

        foreach (var h in body.Hourly)
        {
            if (h.BessDischargeKw > 0)
            {
                Assert.Equal("super-peak", h.TariffTier);
            }

            if (h.BessChargeKw > 0)
            {
                Assert.True(h.TariffTier == "off-peak" || h.SolarGenKw > h.FactoryLoadKw);
            }
        }

        Assert.True(body.DailyBessChargedKwh > 100);
        Assert.True(body.DailyBessDischargedKwh > 100);
    }

    [Fact]
    public async Task BessOptimizeEndpoint_BessOnlyZeroSolar_DeliversPositivePeakShavingAndMonthlySavings()
    {
        var req = new Iso50001BessOptimizeRequest(
            FactoryPeakLoadKw: 900,
            RooftopSolarKwp: 0,
            BessCapacityKwh: 1000,
            RoundTripEfficiencyPct: 92);

        var res = await _client.PostAsJsonAsync("/api/v1/energy/bess-optimize", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<Iso50001BessOptimizeResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal(0.0, body.DailySolarGenKwh, precision: 1);
        Assert.True(body.MonthlySavingsVnd > 0);
        Assert.True(body.MonthlySavingsPct > 2.0);
        Assert.True(body.PeakDemandShavingKw > 50.0);
        Assert.True(body.SuperPeakShavingKw > 50.0);
        Assert.InRange(body.BessCapexPaybackYears, 1.0, 12.0);
    }

    [Fact]
    public async Task BessOptimizeEndpoint_SolarPlusBess_OutperformsSolarOnlyInSavingsAndPeakShaving()
    {
        var solarOnlyRes = await _client.PostAsJsonAsync(
            "/api/v1/energy/bess-optimize",
            new Iso50001BessOptimizeRequest(850, 500, 0, 92));
        var combinedRes = await _client.PostAsJsonAsync(
            "/api/v1/energy/bess-optimize",
            new Iso50001BessOptimizeRequest(850, 500, 1000, 92));

        Assert.Equal(HttpStatusCode.OK, solarOnlyRes.StatusCode);
        Assert.Equal(HttpStatusCode.OK, combinedRes.StatusCode);

        var solarOnly = await solarOnlyRes.Content.ReadFromJsonAsync<Iso50001BessOptimizeResponse>(JsonOpts);
        var combined = await combinedRes.Content.ReadFromJsonAsync<Iso50001BessOptimizeResponse>(JsonOpts);

        Assert.NotNull(solarOnly);
        Assert.NotNull(combined);
        Assert.True(combined.MonthlySavingsVnd > solarOnly.MonthlySavingsVnd);
        Assert.True(combined.PeakDemandShavingKw > solarOnly.PeakDemandShavingKw);
        Assert.True(combined.SuperPeakEnergyShavedPct > solarOnly.SuperPeakEnergyShavedPct);
        Assert.True(combined.AnnualScope2Co2AvoidedTonnes > 450.0);
    }

    [Fact]
    public async Task BessOptimizeEndpoint_HigherRoundTripEfficiency_ReducesLossesAndIncreasesSavings()
    {
        var lowRteRes = await _client.PostAsJsonAsync(
            "/api/v1/energy/bess-optimize",
            new Iso50001BessOptimizeRequest(1000, 400, 1200, 85));
        var highRteRes = await _client.PostAsJsonAsync(
            "/api/v1/energy/bess-optimize",
            new Iso50001BessOptimizeRequest(1000, 400, 1200, 95));

        var lowRte = await lowRteRes.Content.ReadFromJsonAsync<Iso50001BessOptimizeResponse>(JsonOpts);
        var highRte = await highRteRes.Content.ReadFromJsonAsync<Iso50001BessOptimizeResponse>(JsonOpts);

        Assert.NotNull(lowRte);
        Assert.NotNull(highRte);
        Assert.True(highRte.DailyBessLossesKwh < lowRte.DailyBessLossesKwh);
        Assert.True(highRte.MonthlySavingsVnd > lowRte.MonthlySavingsVnd);
    }

    [Fact]
    public async Task BessOptimizeEndpoint_ZeroSolarZeroBess_ReturnsExactZeroSavingsAndCo2()
    {
        var res = await _client.PostAsJsonAsync(
            "/api/v1/energy/bess-optimize",
            new Iso50001BessOptimizeRequest(800, 0, 0, 92));
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<Iso50001BessOptimizeResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.Equal(0L, body.MonthlySavingsVnd);
        Assert.Equal(0.0, body.MonthlySavingsPct, precision: 1);
        Assert.Equal(0.0, body.PeakDemandShavingKw, precision: 1);
        Assert.Equal(0.0, body.AnnualScope2Co2AvoidedTonnes, precision: 1);
        Assert.Equal(0.0, body.BessCapexPaybackYears, precision: 1);
    }

    [Fact]
    public async Task BessOptimizeEndpoint_WithEmbeddedAssetReliability_ReturnsCombinedDossier()
    {
        var req = new Iso50001BessOptimizeRequest(
            FactoryPeakLoadKw: 850,
            RooftopSolarKwp: 500,
            BessCapacityKwh: 800,
            RoundTripEfficiencyPct: 92,
            AssetReliability: new WeibullMaintenanceRequest(
                AssetId: "robot-harmonic-drive",
                OperatingHours: 4800,
                BetaShape: 2.2,
                EtaScaleHours: 12500,
                MttrHours: 10.0,
                UnplannedDowntimeCostPerHrUsd: 2200,
                PlannedPmCostUsd: 2950));

        var res = await _client.PostAsJsonAsync("/api/v1/energy/bess-optimize", req);
        Assert.Equal(HttpStatusCode.OK, res.StatusCode);

        var body = await res.Content.ReadFromJsonAsync<Iso50001BessOptimizeResponse>(JsonOpts);
        Assert.NotNull(body);
        Assert.NotNull(body.AssetReliability);
        Assert.Equal("robot-harmonic-drive", body.AssetReliability.AssetId);
        Assert.True(body.AssetReliability.PmOptimizationBeneficial);
        Assert.True(body.MonthlySavingsVnd > 0);
    }

    [Fact]
    public async Task BessOptimizeEndpoint_OutOfBoundsInputs_Returns400ProblemDetails()
    {
        var badPeak = await _client.PostAsJsonAsync(
            "/api/v1/energy/bess-optimize",
            new Iso50001BessOptimizeRequest(FactoryPeakLoadKw: 50));
        Assert.Equal(HttpStatusCode.BadRequest, badPeak.StatusCode);

        var badSolar = await _client.PostAsJsonAsync(
            "/api/v1/energy/bess-optimize",
            new Iso50001BessOptimizeRequest(RooftopSolarKwp: 1500));
        Assert.Equal(HttpStatusCode.BadRequest, badSolar.StatusCode);

        var badBess = await _client.PostAsJsonAsync(
            "/api/v1/energy/bess-optimize",
            new Iso50001BessOptimizeRequest(BessCapacityKwh: 2500));
        Assert.Equal(HttpStatusCode.BadRequest, badBess.StatusCode);

        var badRte = await _client.PostAsJsonAsync(
            "/api/v1/energy/bess-optimize",
            new Iso50001BessOptimizeRequest(RoundTripEfficiencyPct: 75));
        Assert.Equal(HttpStatusCode.BadRequest, badRte.StatusCode);
    }
}
