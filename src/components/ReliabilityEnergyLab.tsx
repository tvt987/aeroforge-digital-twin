import { useEffect, useMemo, useState } from 'react';
import { formatCompactVnd, formatUsd, formatVnd } from '../data/i18n';
import {
  analyzeWeibullMaintenance,
  createWeibullInputFromPreset,
  DEFAULT_ISO50001_BESS_INPUT,
  getWeibullAssetPreset,
  ISO50001_EVN_TARIFF_VND_KWH,
  optimizeIso50001Bess,
  WEIBULL_ASSET_PRESETS,
} from '../engines/reliabilityEnergyEngine';
import type {
  Iso50001BessInput,
  Lang,
  WeibullAssetId,
  WeibullMaintenanceInput,
  WeibullPmActionStatus,
} from '../types/factory';
import {
  AlertIcon,
  BatteryReliabilityIcon,
  ResetIcon,
  ShieldCheckIcon,
  SolarBoltIcon,
  WaveformIcon,
} from './Icons';

export interface ReliabilityEnergySummaryTelemetry {
  bessSavingsPct: number;
  peakShavingKw: number;
  optimalPmHours: number;
  pmOverdue: boolean;
}

interface ReliabilityEnergyLabProps {
  lang: Lang;
  onSummaryChange?: (summary: ReliabilityEnergySummaryTelemetry) => void;
}

const LAB_COPY = {
  en: {
    eyebrow: 'WEIBULL ASSET SURVIVAL & ISO 50001 BESS DISPATCH STUDIO // V4.0',
    title: 'Predictive Maintenance Weibull RUL & EVN 3-Tier BESS Peak-Shaving Studio',
    desc: 'Couples exact Barlow-Hunter Weibull age-replacement reliability math (MTBF / MTTR / Conditional Median RUL / optimal PM window t*) with an ISO 50001 deterministic 24-hour Vietnam EVN 3-tier industrial tariff & LFP BESS peak-shaving dispatch engine.',
    resetBtn: 'Reset Studio Defaults',
    stressPresetBtn: 'Stress Test: Steep Wear-Out & Zero Solar',
    modAHeader: 'MOD-07A // WEIBULL ASSET SURVIVAL & OPTIMAL PM ANALYZER',
    modBHeader: 'MOD-07B // ISO 50001 24-HOUR EVN 3-TIER TARIFF & BESS PEAK-SHAVING OPTIMIZER',
    selectAsset: 'SELECT FACTORY ASSET',
    operatingHrs: 'Current Operating Hours (t)',
    betaShape: 'Weibull Shape (beta)',
    etaScale: 'Characteristic Life (eta)',
    downtimeCost: 'Unplanned Downtime Cost',
    plannedPmCost: 'Planned PM Replacement Cost',
    regimeConstant: 'CONSTANT HAZARD (RANDOM)',
    regimeMildWear: 'WEAR-OUT REGIME',
    regimeSteepWear: 'STEEP FATIGUE WEAR-OUT',
    kpiReliability: 'Weibull Survival R(t)',
    kpiMtbf: 'MTBF / MTTR',
    kpiRul: 'Median RUL (B50)',
    kpiOptimalPm: 'Optimal PM Window t*',
    kpiSavings: 'Annual Avoided Downtime',
    hazardSub: 'Hazard h(t)',
    dualChartTitle: 'Weibull Survival R(t) & Expected Maintenance Cost/hr U-Curve',
    dualChartSub: 'COBALT = SURVIVAL R(t) [0-100%] · AMBER = EXPECTED COST C(T) [$/HR] · EMERALD = OPTIMAL PM t*',
    reactiveCostLabel: 'Reactive Run-to-Failure',
    optimalCostLabel: 'Optimal Age PM C(t*)',
    costReductionLabel: 'Hourly Cost Reduction',
    avoidedDowntimeLabel: 'Avoided Unplanned Downtime',
    pmStatus: {
      NOMINAL: 'NOMINAL // MONITOR',
      SCHEDULE_WINDOW: 'ENTER PM WINDOW',
      OVERDUE_PM: 'OVERDUE PM // REPLACE',
    } as Record<WeibullPmActionStatus, string>,
    runToFailureHint: 'beta = 1.0 (exponential): condition monitoring beats fixed-age replacement',
    peakLoadSlider: 'Factory Peak Load',
    solarSlider: 'Rooftop Solar PV Capacity',
    bessSlider: 'LFP BESS Storage Capacity',
    rteSlider: 'BESS Round-Trip Efficiency',
    kpiMonthlySav: 'Monthly EVN Savings',
    kpiPeakShave: 'Peak Demand Shaving',
    kpiCo2: 'Annual Scope-2 CO2e Avoided',
    kpiPayback: 'BESS CapEx Payback',
    microgridPayback: 'Combined Solar+BESS Payback',
    superPeakShaveSub: 'Super-Peak Max Cut',
    bessChartTitle: '24-Hour Stacked Load / Solar / BESS Dispatch & State-of-Charge (SoC %)',
    bessChartSub: 'CHARGE OFF-PEAK (22:00-04:00, 1,146 VND) + SOLAR SURPLUS · DISCHARGE SUPER-PEAK (09:30-11:30 & 17:00-20:00, 3,171 VND)',
    legendGrid: 'Net EVN Grid',
    legendSolar: 'Solar Self-Use',
    legendBessDis: 'BESS Discharge',
    legendBessChg: 'BESS Charge',
    legendLoad: 'Baseline Load',
    legendSoc: 'BESS SoC (%)',
    tariffRefTitle: 'VIETNAM EVN 22KV 3-TIER SCHEDULE',
    auditLoad: '24h Load',
    auditSolar: 'Solar Gen',
    auditGrid: 'Net EVN Grid',
    auditBessDis: 'BESS Discharged',
    auditSoc: 'SoC Bounds [10-100%]',
    auditBalance: 'Energy Balance Residual',
    verifiedTag: 'CONSERVED',
  },
  vi: {
    eyebrow: 'PHÂN TÍCH ĐỘ TIN CẬY WEIBULL RUL & TỐI ƯU PIN BESS ISO 50001 // V4.0',
    title: 'Phòng Lab Tuổi Thọ Weibull RUL & Tối Ưu Cắt Đỉnh EVN 3 Bậc Bằng Pin BESS',
    desc: 'Kết hợp mô hình toán học thay thế theo tuổi thọ Barlow-Hunter Weibull (MTBF / MTTR / RUL trung vị có điều kiện / chu kỳ bảo trì tối ưu t*) với thuật toán điều độ pin lưu trữ LFP BESS 24 giờ theo biểu giá 3 khung giờ EVN chuẩn ISO 50001.',
    resetBtn: 'Khôi Phục Mặc Định',
    stressPresetBtn: 'Kịch Bản Mỏi Nặng & Không Solar',
    modAHeader: 'MOD-07A // PHÂN TÍCH SỐNG CÒN WEIBULL & CHU KỲ BẢO TRÌ TỐI ƯU t*',
    modBHeader: 'MOD-07B // TỐI ƯU BIỂU GIÁ EVN 3 BẬC 24H & CẮT ĐỈNH BESS CHUẨN ISO 50001',
    selectAsset: 'CHỌN THIẾT BỊ TRỌNG YẾU NHÀ MÁY',
    operatingHrs: 'Số Giờ Vận Hành Hiện Tại (t)',
    betaShape: 'Hệ Số Hình Dạng Weibull (beta)',
    etaScale: 'Tuổi Thọ Đặc Trưng (eta)',
    downtimeCost: 'Chi Phí Dừng Máy Ngoài Kế Hoạch',
    plannedPmCost: 'Chi Phí Bảo Trì Định Kỳ (PM)',
    regimeConstant: 'HỎNG NGẪU NHIÊN (ĐỀU)',
    regimeMildWear: 'GIAI ĐOẠN HAO MÒN',
    regimeSteepWear: 'HAO MÒN MỎI CẤP TỐC',
    kpiReliability: 'Độ Tin Cậy Sống Còn R(t)',
    kpiMtbf: 'MTBF / MTTR',
    kpiRul: 'Tuổi Thọ Còn Lại RUL (B50)',
    kpiOptimalPm: 'Chu Kỳ PM Tối Ưu t*',
    kpiSavings: 'Tiết Kiệm Dừng Máy / Năm',
    hazardSub: 'Suất Hỏng h(t)',
    dualChartTitle: 'Đồ Thị Kép Xác Suất Sống Còn R(t) & Đường Cong Chữ U Chi Phí Bảo Trì/Giờ',
    dualChartSub: 'XANH COBALT = SỐNG CÒN R(t) [0-100%] · CAM = CHI PHÍ KỲ VỌNG C(T) [$/GIỜ] · XANH LỤC = ĐIỂM TỐI ƯU t*',
    reactiveCostLabel: 'Chạy Đến Hỏng (Bị Động)',
    optimalCostLabel: 'Bảo Trì Chủ Động Tại t*',
    costReductionLabel: 'Giảm Chi Phí Mỗi Giờ',
    avoidedDowntimeLabel: 'Giờ Dừng Máy Tránh Được',
    pmStatus: {
      NOMINAL: 'ỔN ĐỊNH // GIÁM SÁT',
      SCHEDULE_WINDOW: 'VÀO CỬA SỔ PM',
      OVERDUE_PM: 'QUÁ HẠN PM // THAY NGAY',
    } as Record<WeibullPmActionStatus, string>,
    runToFailureHint: 'beta = 1.0 (phân bố mũ): bảo trì theo tình trạng hiệu quả hơn thay định kỳ',
    peakLoadSlider: 'Công Suất Đỉnh Nhà Máy',
    solarSlider: 'Công Suất Điện Mặt Trời Áp Mái',
    bessSlider: 'Dung Lượng Pin Lưu Trữ BESS',
    rteSlider: 'Hiệu Suất Khứ Hồi Pin (RTE)',
    kpiMonthlySav: 'Tiết Kiệm Tiền Điện / Tháng',
    kpiPeakShave: 'Cắt Đỉnh Công Suất (kW)',
    kpiCo2: 'Giảm Phát Thải Scope-2 CO2e',
    kpiPayback: 'Hoàn Vốn Riêng Pin BESS',
    microgridPayback: 'Hoàn Vốn Tổng Solar + BESS',
    superPeakShaveSub: 'Cắt Đỉnh Cao Điểm EVN',
    bessChartTitle: 'Biểu Đồ Xếp Chồng 24H Phụ Tải / Solar / Pin BESS & Mức Pin (SoC %)',
    bessChartSub: 'SẠC GIỜ THẤP ĐIỂM (22:00-04:00, 1.146đ) + DƯ SOLAR · XẢ GIỜ CAO ĐIỂM (09:30-11:30 & 17:00-20:00, 3.171đ)',
    legendGrid: 'Mua Lưới EVN',
    legendSolar: 'Solar Tự Dùng',
    legendBessDis: 'Pin BESS Xả',
    legendBessChg: 'Pin BESS Sạc',
    legendLoad: 'Phụ Tải Gốc',
    legendSoc: 'Mức Pin SoC (%)',
    tariffRefTitle: 'BIỂU GIÁ ĐIỆN SẢN XUẤT EVN 22KV',
    auditLoad: 'Tải 24H',
    auditSolar: 'Phát Solar',
    auditGrid: 'Mua Lưới EVN',
    auditBessDis: 'BESS Xả Đỉnh',
    auditSoc: 'Dải SoC [10-100%]',
    auditBalance: 'Sai Số Bảo Toàn Năng Lượng',
    verifiedTag: 'BẢO TOÀN',
  },
} as const;

function pmStatusBadgeClass(status: WeibullPmActionStatus): string {
  if (status === 'OVERDUE_PM') {
    return 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]';
  }
  if (status === 'SCHEDULE_WINDOW') {
    return 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber-bright)]';
  }
  return 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)]';
}

export function ReliabilityEnergyLab({ lang, onSummaryChange }: ReliabilityEnergyLabProps) {
  const copy = LAB_COPY[lang];

  const [weibullInput, setWeibullInput] = useState<WeibullMaintenanceInput>(() =>
    createWeibullInputFromPreset('cnc-spindle-bearing'),
  );
  const [bessInput, setBessInput] = useState<Iso50001BessInput>(() => ({
    ...DEFAULT_ISO50001_BESS_INPUT,
  }));

  const weibullResult = useMemo(
    () => analyzeWeibullMaintenance(weibullInput),
    [weibullInput],
  );
  const bessResult = useMemo(() => optimizeIso50001Bess(bessInput), [bessInput]);

  useEffect(() => {
    onSummaryChange?.({
      bessSavingsPct: bessResult.monthlySavingsPct,
      peakShavingKw: bessResult.peakDemandShavingKw,
      optimalPmHours: weibullResult.optimalPmIntervalHours,
      pmOverdue: weibullResult.pmActionStatus === 'OVERDUE_PM',
    });
  }, [
    bessResult.monthlySavingsPct,
    bessResult.peakDemandShavingKw,
    weibullResult.optimalPmIntervalHours,
    weibullResult.pmActionStatus,
    onSummaryChange,
  ]);

  const activeAssetPreset = getWeibullAssetPreset(weibullInput.assetId);

  const handleSelectAsset = (assetId: WeibullAssetId) => {
    setWeibullInput(createWeibullInputFromPreset(assetId));
  };

  const handleResetDefaults = () => {
    setWeibullInput(createWeibullInputFromPreset('cnc-spindle-bearing'));
    setBessInput({ ...DEFAULT_ISO50001_BESS_INPUT });
  };

  const handleStressPreset = () => {
    setWeibullInput({
      ...createWeibullInputFromPreset('hydraulic-servo-press'),
      operatingHours: 3_900,
      betaShape: 3.6,
      unplannedDowntimeCostPerHrUsd: 3_800,
    });
    setBessInput({
      factoryPeakLoadKw: 1_400,
      rooftopSolarKwp: 0,
      bessCapacityKwh: 1_600,
      roundTripEfficiencyPct: 92,
    });
  };

  // =========================================================================
  // SVG 1 GEOMETRY — WEIBULL R(t) SURVIVAL + COST/HR U-CURVE (760 x 272)
  // =========================================================================
  const wW = 760;
  const wH = 272;
  const wPadL = 52;
  const wPadR = 56;
  const wPadT = 24;
  const wPadB = 34;
  const wPlotW = wW - wPadL - wPadR;
  const wPlotH = wH - wPadT - wPadB;

  const wMaxHrs = Math.max(
    1000,
    weibullResult.curve[weibullResult.curve.length - 1]?.hours ?? weibullInput.etaScaleHours * 1.5,
  );
  const wMaxCost = Math.max(
    weibullResult.reactiveCostPerHrUsd * 2.4,
    ...weibullResult.curve.slice(3).map((pt) => pt.expectedCostPerHrUsd),
  );
  const wCostAxisMax = Math.ceil(wMaxCost * 2) / 2;

  const wx = (hrs: number) => wPadL + Math.min(1, Math.max(0, hrs / wMaxHrs)) * wPlotW;
  const wySurv = (pct: number) => wPadT + wPlotH - (Math.min(100, Math.max(0, pct)) / 100) * wPlotH;
  const wyCost = (usdHr: number) =>
    wPadT + wPlotH - (Math.min(wCostAxisMax, Math.max(0, usdHr)) / wCostAxisMax) * wPlotH;

  const survivalPoints = weibullResult.curve
    .map((pt) => `${wx(pt.hours).toFixed(1)},${wySurv(pt.survivalPct).toFixed(1)}`)
    .join(' ');
  const survivalArea = `${wx(0).toFixed(1)},${(wPadT + wPlotH).toFixed(1)} ${survivalPoints} ${wx(wMaxHrs).toFixed(1)},${(wPadT + wPlotH).toFixed(1)}`;

  const costCurvePoints = weibullResult.curve
    .filter((pt) => pt.hours >= wMaxHrs * 0.04)
    .map((pt) => `${wx(pt.hours).toFixed(1)},${wyCost(pt.expectedCostPerHrUsd).toFixed(1)}`)
    .join(' ');

  const xOpt = wx(weibullResult.optimalPmIntervalHours);
  const yOptCost = wyCost(weibullResult.optimalCostPerHrUsd);
  const xNow = wx(weibullResult.operatingHours);
  const yNowSurv = wySurv(weibullResult.reliabilityPct);
  const xEta = wx(weibullResult.etaScaleHours);
  const yEtaSurv = wySurv(36.79);
  const yReactive = wyCost(weibullResult.reactiveCostPerHrUsd);
  const pmBandX1 = wx(weibullResult.optimalPmIntervalHours * 0.85);
  const pmBandX2 = wx(weibullResult.optimalPmIntervalHours * 1.05);
  const optLabelX = Math.min(wPadL + wPlotW - 58, Math.max(wPadL + 58, xOpt));

  const costReductionPct =
    weibullResult.reactiveCostPerHrUsd > 0
      ? Math.max(
          0,
          ((weibullResult.reactiveCostPerHrUsd - weibullResult.optimalCostPerHrUsd) /
            weibullResult.reactiveCostPerHrUsd) *
            100,
        )
      : 0;

  // =========================================================================
  // SVG 2 GEOMETRY — 24H STACKED LOAD / SOLAR / BESS + SoC % (760 x 284)
  // =========================================================================
  const bW = 760;
  const bH = 284;
  const bPadL = 52;
  const bPadR = 52;
  const bPadT = 22;
  const bPadB = 34;
  const bPlotW = bW - bPadL - bPadR;
  const bPlotH = bH - bPadT - bPadB;

  const bMaxKwRaw = Math.max(
    bessResult.baselinePeakDemandKw * 1.12,
    ...bessResult.hourly.map((h) =>
      Math.max(
        h.factoryLoadKw + h.bessChargeKw,
        h.netGridImportKw + h.solarSelfConsumedKw + h.bessDischargeKw,
        h.solarGenKw,
      ),
    ),
  );
  const bKwAxisMax = Math.max(250, Math.ceil(bMaxKwRaw / 100) * 100);
  const slotW = bPlotW / 24;
  const barW = Math.max(8, slotW * 0.68);

  const bxSlotCenter = (hour: number) => bPadL + (hour + 0.5) * slotW;
  const byKw = (kw: number) => bPadT + bPlotH - (Math.min(bKwAxisMax, Math.max(0, kw)) / bKwAxisMax) * bPlotH;
  const bySoc = (socPct: number) =>
    bPadT + bPlotH - (Math.min(100, Math.max(0, socPct)) / 100) * bPlotH;

  const baselineLoadLine = bessResult.hourly
    .map((h) => `${bxSlotCenter(h.hour).toFixed(1)},${byKw(h.factoryLoadKw).toFixed(1)}`)
    .join(' ');
  const socLine = bessResult.hourly
    .map((h) => `${bxSlotCenter(h.hour).toFixed(1)},${bySoc(h.socEndPct).toFixed(1)}`)
    .join(' ');

  const operatingSliderMax = Math.max(18_000, Math.round(weibullInput.etaScaleHours * 1.4));

  return (
    <section
      id="reliability-energy"
      data-testid="reliability-energy-section"
      className="cad-grid scroll-mt-16 border-b border-[var(--border)] px-4 py-8 sm:px-6"
    >
      <div className="mx-auto max-w-[1360px]">
        {/* Section Header */}
        <div className="mb-5 flex flex-col justify-between gap-3 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-end">
          <div>
            <div className="flex items-center gap-2">
              <span className="shrink-0 whitespace-nowrap rounded-[2px] bg-[var(--cobalt)] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold tracking-wider text-[var(--on-cobalt)]">
                SEC-07
              </span>
              <span className="font-mono-tech text-[11px] font-bold uppercase tracking-widest text-[var(--cobalt)]">
                {copy.eyebrow}
              </span>
            </div>
            <h2 className="font-display mt-1.5 text-xl font-bold tracking-tight text-[var(--ink)] md:text-2xl">
              {copy.title}
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-[var(--ink-secondary)]">{copy.desc}</p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="re-stress-preset-btn"
              onClick={handleStressPreset}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--amber)] bg-[var(--amber-soft)] px-3 py-2 font-mono-tech text-[11px] font-bold text-[var(--amber-bright)] transition-colors hover:bg-[var(--amber)] hover:text-[var(--on-amber)] cursor-pointer"
            >
              <AlertIcon className="h-3.5 w-3.5" />
              {copy.stressPresetBtn}
            </button>
            <button
              type="button"
              data-testid="re-reset-btn"
              onClick={handleResetDefaults}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 font-mono-tech text-[11px] font-bold text-[var(--ink-secondary)] transition-colors hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
            >
              <ResetIcon className="h-3.5 w-3.5" />
              {copy.resetBtn}
            </button>
          </div>
        </div>

        {/* ===================================================================== */}
        {/* MODULE 07A: WEIBULL ASSET SURVIVAL & PREDICTIVE PM ANALYZER           */}
        {/* ===================================================================== */}
        <div className="mb-6 overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <WaveformIcon className="h-4 w-4 text-[var(--cobalt)]" />
              <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--cobalt)]">
                {copy.modAHeader}
              </span>
            </div>
            <span
              data-testid="weibull-pm-status-badge"
              className={`rounded-[3px] border px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase ${pmStatusBadgeClass(weibullResult.pmActionStatus)}`}
            >
              {copy.pmStatus[weibullResult.pmActionStatus]}
            </span>
          </div>

          <div className="p-4">
            {/* 4 Selectable Factory Asset Cards */}
            <div className="mb-4">
              <span className="mb-2 block font-mono-tech text-[9px] font-bold uppercase tracking-widest text-[var(--muted)]">
                {copy.selectAsset}
              </span>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
                {WEIBULL_ASSET_PRESETS.map((asset) => {
                  const active = asset.id === weibullInput.assetId;
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      data-testid={`weibull-asset-${asset.id}`}
                      aria-pressed={active}
                      onClick={() => handleSelectAsset(asset.id)}
                      className={`flex flex-col rounded-[4px] border border-l-[3px] p-2.5 text-left transition-colors cursor-pointer ${
                        active
                          ? 'border-[var(--cobalt-border)] border-l-[var(--cobalt)] bg-[var(--cobalt-soft)]'
                          : 'border-[var(--border)] border-l-transparent bg-[var(--bg-subtle)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono-tech">
                        <span className="rounded-[2px] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--cobalt)]">
                          {asset.code}
                        </span>
                        <span className="text-[9px] font-semibold text-[var(--muted)]">
                          b={asset.betaShape.toFixed(1)} · n={asset.etaScaleHours.toLocaleString('en-US')}h
                        </span>
                      </div>
                      <span className="font-display mt-1.5 text-xs font-bold text-[var(--ink)]">
                        {lang === 'vi' ? asset.nameVi : asset.nameEn}
                      </span>
                      <span className="mt-0.5 truncate font-mono-tech text-[9px] text-[var(--muted)]">
                        {lang === 'vi' ? asset.componentSpecVi : asset.componentSpecEn}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* 5-Column Weibull Reliability & Economics KPI Strip */}
            <div className="mb-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-5">
              <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 font-mono-tech">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  {copy.kpiReliability}
                </span>
                <span
                  data-testid="weibull-survival-val"
                  className={`mt-1 block text-lg font-bold ${
                    weibullResult.reliabilityPct >= 75
                      ? 'text-[var(--cobalt)]'
                      : weibullResult.reliabilityPct >= 45
                        ? 'text-[var(--amber-bright)]'
                        : 'text-[var(--crimson-bright)]'
                  }`}
                >
                  {weibullResult.reliabilityPct.toFixed(1)}%
                </span>
                <span className="text-[9px] text-[var(--muted)]">
                  {copy.hazardSub}: {weibullResult.hazardRatePer1000Hrs.toFixed(3)} / 1k h
                </span>
              </div>

              <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 font-mono-tech">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  {copy.kpiMtbf}
                </span>
                <span data-testid="weibull-mtbf-val" className="mt-1 block text-lg font-bold text-[var(--ink)]">
                  {weibullResult.mtbfHours.toLocaleString('en-US')} h
                </span>
                <span className="text-[9px] text-[var(--muted)]">
                  MTTR {weibullResult.mttrHours.toFixed(1)} h · Fail {formatUsd(weibullResult.unplannedFailureCostUsd)}
                </span>
              </div>

              <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 font-mono-tech">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  {copy.kpiRul}
                </span>
                <span
                  data-testid="weibull-rul-val"
                  className="mt-1 block text-lg font-bold text-[var(--cobalt)]"
                >
                  {weibullResult.medianRulHours.toLocaleString('en-US')} h
                </span>
                <span className="text-[9px] text-[var(--muted)]">
                  P(Fail now): {weibullResult.cumulativeFailurePct.toFixed(1)}%
                </span>
              </div>

              <div className="rounded-[4px] border border-l-[3px] border-[var(--emerald)]/50 border-l-[var(--emerald)] bg-[var(--emerald-soft)] p-3 font-mono-tech">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--emerald-bright)]">
                  {copy.kpiOptimalPm}
                </span>
                <span
                  data-testid="weibull-tstar-val"
                  className="mt-1 block text-lg font-bold text-[var(--ink)]"
                >
                  {weibullResult.optimalPmIntervalHours.toLocaleString('en-US')} h
                </span>
                <span className="text-[9px] font-semibold text-[var(--ink-secondary)]">
                  {weibullResult.hoursUntilOptimalPm >= 0
                    ? `+${weibullResult.hoursUntilOptimalPm.toLocaleString('en-US')} h remaining`
                    : `${weibullResult.hoursUntilOptimalPm.toLocaleString('en-US')} h overdue`}
                </span>
              </div>

              <div className="col-span-2 rounded-[4px] border border-l-[3px] border-[var(--cobalt-border)] border-l-[var(--cobalt)] bg-[var(--cobalt-soft)] p-3 font-mono-tech sm:col-span-1">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--cobalt)]">
                  {copy.kpiSavings}
                </span>
                <span
                  data-testid="weibull-savings-usd"
                  className="mt-1 block text-lg font-bold text-[var(--emerald-bright)]"
                >
                  {formatUsd(weibullResult.annualAvoidedDowntimeSavingsUsd)}/yr
                </span>
                <span className="text-[9px] font-semibold text-[var(--ink-secondary)]">
                  {formatCompactVnd(weibullResult.annualAvoidedDowntimeSavingsVnd, lang)} ·{' '}
                  {weibullResult.avoidedDowntimeHoursPerYear.toFixed(1)} h/yr
                </span>
              </div>
            </div>

            {/* 12-Col Split: Sliders (4 cols) + Dual SVG Curve (8 cols) */}
            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left 4 Cols: Weibull Controls */}
              <div className="flex flex-col justify-between gap-3 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5 lg:col-span-4">
                <div className="space-y-3">
                  <div className="flex items-center justify-between border-b border-[var(--border)] pb-2 font-mono-tech text-[10px]">
                    <span className="font-bold text-[var(--ink)]">
                      {activeAssetPreset.code} · {lang === 'vi' ? activeAssetPreset.nameVi : activeAssetPreset.nameEn}
                    </span>
                    <span className="rounded-[2px] bg-[var(--surface)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--cobalt)]">
                      {weibullInput.betaShape <= 1.05
                        ? copy.regimeConstant
                        : weibullInput.betaShape < 2.5
                          ? copy.regimeMildWear
                          : copy.regimeSteepWear}
                    </span>
                  </div>

                  {/* Operating Hours */}
                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                      <label htmlFor="weibull-hours-slider" className="font-semibold text-[var(--ink-secondary)]">
                        {copy.operatingHrs}
                      </label>
                      <span className="font-bold text-[var(--cobalt)]">
                        {weibullInput.operatingHours.toLocaleString('en-US')} h
                      </span>
                    </div>
                    <input
                      id="weibull-hours-slider"
                      data-testid="weibull-hours-slider"
                      type="range"
                      min={0}
                      max={operatingSliderMax}
                      step={100}
                      value={weibullInput.operatingHours}
                      onChange={(e) =>
                        setWeibullInput((prev) => ({
                          ...prev,
                          operatingHours: Number(e.target.value),
                        }))
                      }
                      className="af-slider"
                    />
                  </div>

                  {/* Weibull Shape Beta */}
                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                      <label htmlFor="weibull-beta-slider" className="font-semibold text-[var(--ink-secondary)]">
                        {copy.betaShape}
                      </label>
                      <span className="font-bold text-[var(--amber-bright)]">
                        beta = {weibullInput.betaShape.toFixed(1)}
                      </span>
                    </div>
                    <input
                      id="weibull-beta-slider"
                      data-testid="weibull-beta-slider"
                      type="range"
                      min={1.0}
                      max={4.0}
                      step={0.1}
                      value={weibullInput.betaShape}
                      onChange={(e) =>
                        setWeibullInput((prev) => ({
                          ...prev,
                          betaShape: Number(e.target.value),
                        }))
                      }
                      className="af-slider af-slider-amber"
                    />
                  </div>

                  {/* Characteristic Life Eta */}
                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                      <label htmlFor="weibull-eta-slider" className="font-semibold text-[var(--ink-secondary)]">
                        {copy.etaScale}
                      </label>
                      <span className="font-bold text-[var(--ink)]">
                        {weibullInput.etaScaleHours.toLocaleString('en-US')} h
                      </span>
                    </div>
                    <input
                      id="weibull-eta-slider"
                      data-testid="weibull-eta-slider"
                      type="range"
                      min={2000}
                      max={25000}
                      step={250}
                      value={weibullInput.etaScaleHours}
                      onChange={(e) =>
                        setWeibullInput((prev) => ({
                          ...prev,
                          etaScaleHours: Number(e.target.value),
                        }))
                      }
                      className="af-slider"
                    />
                  </div>

                  {/* Unplanned Downtime Cost ($/hr) */}
                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                      <label htmlFor="weibull-downtime-slider" className="font-semibold text-[var(--ink-secondary)]">
                        {copy.downtimeCost}
                      </label>
                      <span className="font-bold text-[var(--crimson-bright)]">
                        {formatUsd(weibullInput.unplannedDowntimeCostPerHrUsd)}/hr
                      </span>
                    </div>
                    <input
                      id="weibull-downtime-slider"
                      data-testid="weibull-downtime-slider"
                      type="range"
                      min={500}
                      max={6000}
                      step={50}
                      value={weibullInput.unplannedDowntimeCostPerHrUsd}
                      onChange={(e) =>
                        setWeibullInput((prev) => ({
                          ...prev,
                          unplannedDowntimeCostPerHrUsd: Number(e.target.value),
                        }))
                      }
                      className="af-slider af-slider-amber"
                    />
                  </div>

                  {/* Planned PM Cost ($) */}
                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                      <label htmlFor="weibull-pmcost-slider" className="font-semibold text-[var(--ink-secondary)]">
                        {copy.plannedPmCost}
                      </label>
                      <span className="font-bold text-[var(--emerald-bright)]">
                        {formatUsd(weibullInput.plannedPmCostUsd)}
                      </span>
                    </div>
                    <input
                      id="weibull-pmcost-slider"
                      data-testid="weibull-pmcost-slider"
                      type="range"
                      min={300}
                      max={8000}
                      step={50}
                      value={weibullInput.plannedPmCostUsd}
                      onChange={(e) =>
                        setWeibullInput((prev) => ({
                          ...prev,
                          plannedPmCostUsd: Number(e.target.value),
                        }))
                      }
                      className="af-slider af-slider-emerald"
                    />
                  </div>
                </div>

                {/* Reactive vs Optimal Hourly Cost Comparison */}
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono-tech text-[10px]">
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-[var(--muted)]">{copy.reactiveCostLabel}</span>
                    <span className="font-bold text-[var(--crimson-bright)]">
                      ${weibullResult.reactiveCostPerHrUsd.toFixed(2)} / hr
                    </span>
                  </div>
                  <div className="flex items-center justify-between py-0.5">
                    <span className="text-[var(--muted)]">{copy.optimalCostLabel}</span>
                    <span className="font-bold text-[var(--emerald-bright)]">
                      ${weibullResult.optimalCostPerHrUsd.toFixed(2)} / hr
                    </span>
                  </div>
                  <div className="mt-1 flex items-center justify-between border-t border-[var(--border)] pt-1">
                    <span className="font-bold text-[var(--ink)]">{copy.costReductionLabel}</span>
                    <span className="rounded-[2px] bg-[var(--emerald-soft)] px-1.5 py-0.5 font-bold text-[var(--emerald-bright)]">
                      -{costReductionPct.toFixed(1)}%
                    </span>
                  </div>
                  {!weibullResult.pmOptimizationBeneficial && (
                    <p className="mt-1.5 text-[9px] text-[var(--amber-bright)]">
                      {copy.runToFailureHint}
                    </p>
                  )}
                </div>
              </div>

              {/* Right 8 Cols: Crisp Dual-Curve Inline SVG */}
              <div className="flex flex-col justify-between rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 lg:col-span-8">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                  <div>
                    <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                      {copy.dualChartTitle}
                    </h3>
                    <p className="font-mono-tech text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                      {copy.dualChartSub}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-3 font-mono-tech text-[9px]">
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--cobalt)]">
                      <span className="h-0.5 w-3 bg-[var(--cobalt)]" /> R(t) %
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--amber-bright)]">
                      <span className="h-0.5 w-3 bg-[var(--amber)]" /> C(T) $/hr
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[var(--emerald-bright)]">
                      <span className="h-2.5 w-2.5 rounded-[1px] bg-[var(--emerald)]" /> t* PM
                    </span>
                  </div>
                </div>

                <div className="overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--surface)] p-2">
                  <svg
                    data-testid="weibull-dual-svg"
                    viewBox={`0 0 ${wW} ${wH}`}
                    className="h-64 w-full"
                    role="img"
                    aria-label="Weibull Survival Probability and Expected Maintenance Cost per Hour U-Curve"
                  >
                    <defs>
                      <linearGradient id="weibullSurvGrad" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="0%" stopColor="var(--cobalt)" stopOpacity="0.22" />
                        <stop offset="100%" stopColor="var(--cobalt)" stopOpacity="0.02" />
                      </linearGradient>
                    </defs>

                    {/* Optimal PM Replacement Window Shaded Band */}
                    {weibullResult.pmOptimizationBeneficial && (
                      <rect
                        x={pmBandX1}
                        y={wPadT}
                        width={Math.max(6, pmBandX2 - pmBandX1)}
                        height={wPlotH}
                        fill="var(--emerald)"
                        fillOpacity="0.11"
                      />
                    )}

                    {/* Horizontal Grid Lines + Left Survival Axis (%) + Right Cost Axis ($/hr) */}
                    {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                      const pct = Math.round(frac * 100);
                      const costTick = wCostAxisMax * frac;
                      const y = wySurv(pct);
                      return (
                        <g key={pct}>
                          <line
                            x1={wPadL}
                            y1={y}
                            x2={wPadL + wPlotW}
                            y2={y}
                            stroke="var(--border)"
                            strokeDasharray="3 3"
                          />
                          <text
                            x={wPadL - 6}
                            y={y + 3}
                            textAnchor="end"
                            fill="var(--cobalt)"
                            fontSize="9"
                            fontWeight="600"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {pct}%
                          </text>
                          <text
                            x={wPadL + wPlotW + 6}
                            y={y + 3}
                            textAnchor="start"
                            fill="var(--amber-bright)"
                            fontSize="9"
                            fontWeight="600"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            ${costTick.toFixed(1)}
                          </text>
                        </g>
                      );
                    })}

                    {/* X-Axis Operating Hour Ticks */}
                    {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                      const hrs = Math.round(wMaxHrs * frac);
                      const x = wx(hrs);
                      return (
                        <g key={hrs}>
                          <line
                            x1={x}
                            y1={wPadT}
                            x2={x}
                            y2={wPadT + wPlotH}
                            stroke="var(--border)"
                            strokeWidth="0.6"
                          />
                          <text
                            x={x}
                            y={wH - 10}
                            textAnchor="middle"
                            fill="var(--muted)"
                            fontSize="9"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {hrs >= 1000 ? `${(hrs / 1000).toFixed(1)}k h` : `${hrs} h`}
                          </text>
                        </g>
                      );
                    })}

                    {/* Reactive Run-to-Failure Asymptote Line */}
                    <line
                      x1={wPadL}
                      y1={yReactive}
                      x2={wPadL + wPlotW}
                      y2={yReactive}
                      stroke="var(--crimson)"
                      strokeWidth="1.2"
                      strokeDasharray="5 3"
                    />
                    <text
                      x={wPadL + wPlotW - 4}
                      y={Math.max(wPadT + 11, yReactive - 4)}
                      textAnchor="end"
                      fill="var(--crimson-bright)"
                      fontSize="8.5"
                      fontWeight="700"
                      fontFamily="JetBrains Mono, monospace"
                    >
                      REACTIVE ${weibullResult.reactiveCostPerHrUsd.toFixed(2)}/hr
                    </text>

                    {/* Weibull Survival R(t) Area + Curve */}
                    <polygon points={survivalArea} fill="url(#weibullSurvGrad)" />
                    <polyline
                      points={survivalPoints}
                      fill="none"
                      stroke="var(--cobalt)"
                      strokeWidth="2.3"
                      strokeLinejoin="round"
                    />

                    {/* Characteristic Life Marker R(eta) = 36.8% */}
                    <circle
                      cx={xEta}
                      cy={yEtaSurv}
                      r={3.5}
                      fill="var(--surface)"
                      stroke="var(--cobalt)"
                      strokeWidth="1.8"
                    />

                    {/* Expected Maintenance Cost/hr U-Curve */}
                    <polyline
                      points={costCurvePoints}
                      fill="none"
                      stroke="var(--amber)"
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                    />

                    {/* Current Operating Age Vertical Marker */}
                    <line
                      x1={xNow}
                      y1={wPadT}
                      x2={xNow}
                      y2={wPadT + wPlotH}
                      stroke="var(--cobalt)"
                      strokeWidth="1.3"
                      strokeDasharray="3 2"
                    />
                    <circle
                      cx={xNow}
                      cy={yNowSurv}
                      r={4.2}
                      fill="var(--cobalt)"
                      stroke="var(--surface)"
                      strokeWidth="1.5"
                    />

                    {/* Exact Optimal PM Window t* Pinpoint Crosshair */}
                    {weibullResult.pmOptimizationBeneficial && (
                      <g>
                        <line
                          x1={xOpt}
                          y1={wPadT}
                          x2={xOpt}
                          y2={wPadT + wPlotH}
                          stroke="var(--emerald)"
                          strokeWidth="1.8"
                        />
                        <circle
                          cx={xOpt}
                          cy={yOptCost}
                          r={5.2}
                          fill="var(--emerald)"
                          stroke="var(--surface)"
                          strokeWidth="1.8"
                        />
                        <rect
                          x={optLabelX - 54}
                          y={wPadT + 3}
                          width={108}
                          height={17}
                          rx={3}
                          fill="var(--emerald)"
                        />
                        <text
                          x={optLabelX}
                          y={wPadT + 14.5}
                          textAnchor="middle"
                          fill="var(--on-emerald)"
                          fontSize="8.8"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          t* = {weibullResult.optimalPmIntervalHours.toLocaleString('en-US')} h
                        </text>
                      </g>
                    )}
                  </svg>
                </div>

                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 px-1 font-mono-tech text-[10px] text-[var(--ink-secondary)]">
                  <span>
                    R(eta = {weibullResult.etaScaleHours.toLocaleString('en-US')}h) = 36.8% (e^-1)
                  </span>
                  <span>
                    {copy.avoidedDowntimeLabel}:{' '}
                    <strong className="text-[var(--emerald-bright)]">
                      {weibullResult.avoidedDowntimeHoursPerYear.toFixed(1)} hrs/yr
                    </strong>
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* ===================================================================== */}
        {/* MODULE 07B: ISO 50001 24H EVN 3-TIER TARIFF & BESS OPTIMIZER          */}
        {/* ===================================================================== */}
        <div className="overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <BatteryReliabilityIcon className="h-4 w-4 text-[var(--emerald-bright)]" />
              <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--emerald-bright)]">
                {copy.modBHeader}
              </span>
            </div>
            <span className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--emerald)] bg-[var(--emerald-soft)] px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[var(--emerald-bright)]">
              <ShieldCheckIcon className="h-3 w-3" />
              ISO 50001 · {copy.verifiedTag}
            </span>
          </div>

          <div className="p-4">
            {/* 4-Column ISO 50001 BESS Executive KPI Strip */}
            <div className="mb-4 grid grid-cols-1 gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
              <div className="rounded-[4px] border border-l-[3px] border-[var(--emerald)]/50 border-l-[var(--emerald)] bg-[var(--emerald-soft)] p-3 font-mono-tech">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-bold uppercase tracking-wider text-[var(--emerald-bright)]">
                    {copy.kpiMonthlySav}
                  </span>
                  <span
                    data-testid="bess-savings-pct"
                    className="rounded-[2px] bg-[var(--emerald)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--on-emerald)]"
                  >
                    -{bessResult.monthlySavingsPct.toFixed(1)}%
                  </span>
                </div>
                <span
                  data-testid="bess-monthly-savings"
                  className="mt-1 block text-lg font-bold text-[var(--ink)]"
                >
                  {formatVnd(bessResult.monthlySavingsVnd, lang)}
                </span>
                <span className="text-[9px] font-semibold text-[var(--ink-secondary)]">
                  {formatUsd(bessResult.annualSavingsUsd)}/yr ({formatCompactVnd(bessResult.annualSavingsVnd, lang)})
                </span>
              </div>

              <div className="rounded-[4px] border border-l-[3px] border-[var(--cobalt-border)] border-l-[var(--cobalt)] bg-[var(--bg-subtle)] p-3 font-mono-tech">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  {copy.kpiPeakShave}
                </span>
                <span
                  data-testid="bess-peak-shaving-kw"
                  className="mt-1 block text-lg font-bold text-[var(--cobalt)]"
                >
                  -{bessResult.peakDemandShavingKw.toFixed(1)} kW
                </span>
                <span className="text-[9px] text-[var(--ink-secondary)]">
                  {copy.superPeakShaveSub}: -{bessResult.superPeakShavingKw.toFixed(1)} kW (
                  {bessResult.superPeakEnergyShavedPct.toFixed(1)}%)
                </span>
              </div>

              <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 font-mono-tech">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  {copy.kpiCo2}
                </span>
                <span
                  data-testid="bess-co2-tonnes"
                  className="mt-1 block text-lg font-bold text-[var(--emerald-bright)]"
                >
                  {bessResult.annualScope2Co2AvoidedTonnes.toFixed(1)} tCO2e/yr
                </span>
                <span className="text-[9px] text-[var(--muted)]">
                  MONRE Grid 0.6766 kg/kWh
                </span>
              </div>

              <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 font-mono-tech">
                <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
                  {copy.kpiPayback}
                </span>
                <span
                  data-testid="bess-payback-years"
                  className="mt-1 block text-lg font-bold text-[var(--amber-bright)]"
                >
                  {bessResult.bessCapexPaybackYears > 0
                    ? `${bessResult.bessCapexPaybackYears.toFixed(1)} ${lang === 'vi' ? 'năm' : 'yrs'}`
                    : '—'}
                </span>
                <span className="text-[9px] text-[var(--muted)]">
                  {copy.microgridPayback}:{' '}
                  {bessResult.totalMicrogridPaybackYears > 0
                    ? `${bessResult.totalMicrogridPaybackYears.toFixed(1)} ${lang === 'vi' ? 'năm' : 'yrs'}`
                    : '—'}
                </span>
              </div>
            </div>

            {/* 12-Col Split: Sliders + EVN Tariff Card (4 cols) & 24h Stacked SVG (8 cols) */}
            <div className="grid gap-4 lg:grid-cols-12">
              {/* Left 4 Cols: ISO 50001 Controls */}
              <div className="flex flex-col justify-between gap-3 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3.5 lg:col-span-4">
                <div className="space-y-3.5">
                  {/* Factory Peak Load (200-2000 kW) */}
                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                      <label htmlFor="iso-peak-slider" className="font-semibold text-[var(--ink-secondary)]">
                        {copy.peakLoadSlider}
                      </label>
                      <span className="font-bold text-[var(--ink)]">
                        {bessInput.factoryPeakLoadKw.toLocaleString('en-US')} kW
                      </span>
                    </div>
                    <input
                      id="iso-peak-slider"
                      data-testid="iso-peak-slider"
                      type="range"
                      min={200}
                      max={2000}
                      step={25}
                      value={bessInput.factoryPeakLoadKw}
                      onChange={(e) =>
                        setBessInput((prev) => ({
                          ...prev,
                          factoryPeakLoadKw: Number(e.target.value),
                        }))
                      }
                      className="af-slider"
                    />
                    <div className="mt-0.5 flex justify-between font-mono-tech text-[9px] text-[var(--muted)]">
                      <span>200 kW</span>
                      <span>1,100 kW</span>
                      <span>2,000 kW</span>
                    </div>
                  </div>

                  {/* Rooftop Solar (0-1000 kWp) */}
                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                      <label htmlFor="iso-solar-slider" className="font-semibold text-[var(--ink-secondary)]">
                        {copy.solarSlider}
                      </label>
                      <span className="font-bold text-[var(--amber-bright)]">
                        {bessInput.rooftopSolarKwp.toLocaleString('en-US')} kWp
                      </span>
                    </div>
                    <input
                      id="iso-solar-slider"
                      data-testid="iso-solar-slider"
                      type="range"
                      min={0}
                      max={1000}
                      step={25}
                      value={bessInput.rooftopSolarKwp}
                      onChange={(e) =>
                        setBessInput((prev) => ({
                          ...prev,
                          rooftopSolarKwp: Number(e.target.value),
                        }))
                      }
                      className="af-slider af-slider-amber"
                    />
                    <div className="mt-0.5 flex justify-between font-mono-tech text-[9px] text-[var(--muted)]">
                      <span>0 kWp</span>
                      <span>500 kWp</span>
                      <span>1,000 kWp</span>
                    </div>
                  </div>

                  {/* BESS Capacity (0-2000 kWh) */}
                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                      <label htmlFor="iso-bess-slider" className="font-semibold text-[var(--ink-secondary)]">
                        {copy.bessSlider}
                      </label>
                      <span className="font-bold text-[var(--emerald-bright)]">
                        {bessInput.bessCapacityKwh.toLocaleString('en-US')} kWh
                      </span>
                    </div>
                    <input
                      id="iso-bess-slider"
                      data-testid="iso-bess-slider"
                      type="range"
                      min={0}
                      max={2000}
                      step={50}
                      value={bessInput.bessCapacityKwh}
                      onChange={(e) =>
                        setBessInput((prev) => ({
                          ...prev,
                          bessCapacityKwh: Number(e.target.value),
                        }))
                      }
                      className="af-slider af-slider-emerald"
                    />
                    <div className="mt-0.5 flex justify-between font-mono-tech text-[9px] text-[var(--muted)]">
                      <span>0 kWh</span>
                      <span>1,000 kWh</span>
                      <span>2,000 kWh</span>
                    </div>
                  </div>

                  {/* Round-Trip Efficiency (85-95%) */}
                  <div>
                    <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                      <label htmlFor="iso-rte-slider" className="font-semibold text-[var(--ink-secondary)]">
                        {copy.rteSlider}
                      </label>
                      <span className="font-bold text-[var(--cobalt)]">
                        {bessInput.roundTripEfficiencyPct}% RTE
                      </span>
                    </div>
                    <input
                      id="iso-rte-slider"
                      data-testid="iso-rte-slider"
                      type="range"
                      min={85}
                      max={95}
                      step={1}
                      value={bessInput.roundTripEfficiencyPct}
                      onChange={(e) =>
                        setBessInput((prev) => ({
                          ...prev,
                          roundTripEfficiencyPct: Number(e.target.value),
                        }))
                      }
                      className="af-slider"
                    />
                    <div className="mt-0.5 flex justify-between font-mono-tech text-[9px] text-[var(--muted)]">
                      <span>85%</span>
                      <span>90%</span>
                      <span>95%</span>
                    </div>
                  </div>
                </div>

                {/* Official EVN 3-Tier Tariff & CapEx Plate */}
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--surface)] p-2.5 font-mono-tech text-[10px]">
                  <span className="mb-1.5 block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    {copy.tariffRefTitle}
                  </span>
                  <div className="space-y-1">
                    <div className="flex justify-between">
                      <span className="text-[var(--emerald-bright)]">Off-Peak (22:00-04:00)</span>
                      <strong className="text-[var(--ink)]">
                        {ISO50001_EVN_TARIFF_VND_KWH.offPeak.toLocaleString('en-US')} VND
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--cobalt)]">Normal Window</span>
                      <strong className="text-[var(--ink)]">
                        {ISO50001_EVN_TARIFF_VND_KWH.normal.toLocaleString('en-US')} VND
                      </strong>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-[var(--crimson-bright)]">Super-Peak (09:30/17:00)</span>
                      <strong className="text-[var(--ink)]">
                        {ISO50001_EVN_TARIFF_VND_KWH.superPeak.toLocaleString('en-US')} VND
                      </strong>
                    </div>
                  </div>
                  <div className="mt-2 flex justify-between border-t border-[var(--border)] pt-1.5 text-[9px]">
                    <span className="text-[var(--muted)]">BESS CapEx / Total EPC</span>
                    <strong className="text-[var(--ink)]">
                      {formatCompactVnd(bessResult.bessCapexVnd, lang)} /{' '}
                      {formatCompactVnd(bessResult.totalCapexVnd, lang)}
                    </strong>
                  </div>
                </div>
              </div>

              {/* Right 8 Cols: 24-Hour Stacked SVG Load / Solar / BESS + SoC% Profile */}
              <div className="flex flex-col justify-between rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 lg:col-span-8">
                <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                  <div className="flex items-center gap-2">
                    <SolarBoltIcon className="h-4 w-4 text-[var(--amber)]" />
                    <div>
                      <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                        {copy.bessChartTitle}
                      </h3>
                      <p className="font-mono-tech text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                        {copy.bessChartSub}
                      </p>
                    </div>
                  </div>
                </div>

                {/* Crisp Legend Strip */}
                <div className="mb-2 flex flex-wrap items-center gap-3 px-1 font-mono-tech text-[9.5px]">
                  <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                    <span className="h-2.5 w-2.5 rounded-[1px] bg-[var(--cobalt)]" />
                    {copy.legendGrid}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                    <span className="h-2.5 w-2.5 rounded-[1px] bg-[var(--amber)]" />
                    {copy.legendSolar}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                    <span className="h-2.5 w-2.5 rounded-[1px] bg-[var(--emerald)]" />
                    {copy.legendBessDis}
                  </span>
                  <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                    <span className="h-2.5 w-2.5 rounded-[1px] border border-[var(--emerald)] bg-[var(--emerald-soft)]" />
                    {copy.legendBessChg}
                  </span>
                  <span className="inline-flex items-center gap-1 font-semibold text-[var(--ink)]">
                    <span className="h-0.5 w-3 border-t-2 border-dashed border-[var(--ink)]" />
                    {copy.legendLoad}
                  </span>
                  <span className="inline-flex items-center gap-1 font-bold text-[var(--violet)]">
                    <span className="h-0.5 w-3 bg-[var(--violet)]" />
                    {copy.legendSoc}
                  </span>
                </div>

                <div className="overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--surface)] p-2">
                  <svg
                    data-testid="bess-dispatch-svg"
                    viewBox={`0 0 ${bW} ${bH}`}
                    className="h-64 w-full"
                    role="img"
                    aria-label="24-hour stacked factory load, rooftop solar PV, BESS peak-shaving dispatch, and State-of-Charge curve"
                  >
                    {/* EVN 3-Tier Tariff Background Bands */}
                    {bessResult.hourly.map((pt) => {
                      const fill =
                        pt.tariffTier === 'super-peak'
                          ? 'var(--peak-band)'
                          : pt.tariffTier === 'off-peak'
                            ? 'var(--offpeak-band)'
                            : 'transparent';
                      if (fill === 'transparent') return null;
                      return (
                        <rect
                          key={`band-${pt.hour}`}
                          x={bPadL + pt.hour * slotW}
                          y={bPadT}
                          width={slotW}
                          height={bPlotH}
                          fill={fill}
                        />
                      );
                    })}

                    {/* Horizontal Grid Lines + Left kW Axis + Right SoC % Axis */}
                    {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                      const kwTick = Math.round(bKwAxisMax * frac);
                      const socTick = Math.round(frac * 100);
                      const y = byKw(kwTick);
                      return (
                        <g key={kwTick}>
                          <line
                            x1={bPadL}
                            y1={y}
                            x2={bPadL + bPlotW}
                            y2={y}
                            stroke="var(--border)"
                            strokeDasharray="3 3"
                          />
                          <text
                            x={bPadL - 6}
                            y={y + 3}
                            textAnchor="end"
                            fill="var(--muted)"
                            fontSize="9"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {kwTick}
                          </text>
                          <text
                            x={bPadL + bPlotW + 6}
                            y={y + 3}
                            textAnchor="start"
                            fill="var(--violet)"
                            fontSize="9"
                            fontWeight="600"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {socTick}%
                          </text>
                        </g>
                      );
                    })}

                    {/* 10% BESS Minimum SoC Reserve Floor Reference */}
                    {bessInput.bessCapacityKwh > 0 && (
                      <line
                        x1={bPadL}
                        y1={bySoc(10)}
                        x2={bPadL + bPlotW}
                        y2={bySoc(10)}
                        stroke="var(--violet)"
                        strokeOpacity="0.45"
                        strokeWidth="1"
                        strokeDasharray="2 3"
                      />
                    )}

                    {/* Stacked Hourly Bars: Net Grid + Solar Self-Use + BESS Discharge (+ Charge Cap) */}
                    {bessResult.hourly.map((h) => {
                      const x = bxSlotCenter(h.hour) - barW / 2;
                      const baseY = bPadT + bPlotH;

                      const gridH = (h.netGridImportKw / bKwAxisMax) * bPlotH;
                      const solarH = (h.solarSelfConsumedKw / bKwAxisMax) * bPlotH;
                      const disH = (h.bessDischargeKw / bKwAxisMax) * bPlotH;
                      const chgH = (h.bessChargeKw / bKwAxisMax) * bPlotH;

                      // Grid bar sits at base; during off-peak charging, split grid into load-serving + BESS-charging
                      const gridServingLoadKw = Math.max(0, h.netGridImportKw - (h.tariffTier === 'off-peak' ? h.bessChargeKw : 0));
                      const gridLoadH = (gridServingLoadKw / bKwAxisMax) * bPlotH;
                      const yGridLoad = baseY - gridLoadH;
                      const ySolar = yGridLoad - solarH;
                      const yDis = ySolar - disH;
                      const yChg =
                        h.tariffTier === 'off-peak'
                          ? baseY - gridH
                          : yDis - chgH;

                      return (
                        <g key={`bar-${h.hour}`}>
                          {gridLoadH > 0.4 && (
                            <rect
                              x={x}
                              y={yGridLoad}
                              width={barW}
                              height={gridLoadH}
                              fill="var(--cobalt)"
                              fillOpacity="0.80"
                            />
                          )}
                          {solarH > 0.4 && (
                            <rect
                              x={x}
                              y={ySolar}
                              width={barW}
                              height={solarH}
                              fill="var(--amber)"
                              fillOpacity="0.84"
                            />
                          )}
                          {disH > 0.4 && (
                            <rect
                              x={x}
                              y={yDis}
                              width={barW}
                              height={disH}
                              fill="var(--emerald)"
                              fillOpacity="0.90"
                            />
                          )}
                          {chgH > 0.4 && (
                            <rect
                              x={x}
                              y={yChg}
                              width={barW}
                              height={chgH}
                              fill="var(--emerald)"
                              fillOpacity="0.22"
                              stroke="var(--emerald)"
                              strokeWidth="1.2"
                            />
                          )}
                        </g>
                      );
                    })}

                    {/* Baseline Factory Load Dashed Envelope Line */}
                    <polyline
                      points={baselineLoadLine}
                      fill="none"
                      stroke="var(--ink)"
                      strokeWidth="1.8"
                      strokeDasharray="4 3"
                      strokeLinejoin="round"
                    />

                    {/* BESS State-of-Charge (SoC %) Curve */}
                    {bessInput.bessCapacityKwh > 0 && (
                      <g>
                        <polyline
                          points={socLine}
                          fill="none"
                          stroke="var(--violet)"
                          strokeWidth="2.4"
                          strokeLinejoin="round"
                        />
                        {bessResult.hourly.map((h) => (
                          <circle
                            key={`soc-${h.hour}`}
                            cx={bxSlotCenter(h.hour)}
                            cy={bySoc(h.socEndPct)}
                            r={2.4}
                            fill="var(--violet)"
                            stroke="var(--surface)"
                            strokeWidth="1"
                          >
                            <title>
                              {`${String(h.hour).padStart(2, '0')}:00 | Load ${h.factoryLoadKw} kW | Solar ${h.solarGenKw} kW | Grid ${h.netGridImportKw} kW | BESS ${h.bessDischargeKw > 0 ? `-${h.bessDischargeKw}` : `+${h.bessChargeKw}`} kW | SoC ${h.socEndPct}%`}
                            </title>
                          </circle>
                        ))}
                      </g>
                    )}

                    {/* X-Axis Hour Labels */}
                    {[0, 3, 6, 9, 12, 15, 18, 21, 23].map((h) => (
                      <text
                        key={`hr-${h}`}
                        x={bxSlotCenter(h)}
                        y={bH - 10}
                        textAnchor="middle"
                        fill="var(--muted)"
                        fontSize="9"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {String(h).padStart(2, '0')}:00
                      </text>
                    ))}
                  </svg>
                </div>

                {/* ISO 50001 24-Hour Energy Conservation Audit Strip */}
                <div className="mt-2.5 grid grid-cols-2 gap-1.5 font-mono-tech text-[10px] sm:grid-cols-3 xl:grid-cols-6">
                  <div className="rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
                    <span className="block text-[8px] uppercase text-[var(--muted)]">{copy.auditLoad}</span>
                    <strong className="text-[var(--ink)]">{bessResult.dailyLoadKwh.toLocaleString('en-US')} kWh</strong>
                  </div>
                  <div className="rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
                    <span className="block text-[8px] uppercase text-[var(--muted)]">{copy.auditSolar}</span>
                    <strong className="text-[var(--amber-bright)]">{bessResult.dailySolarGenKwh.toLocaleString('en-US')} kWh</strong>
                  </div>
                  <div className="rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
                    <span className="block text-[8px] uppercase text-[var(--muted)]">{copy.auditGrid}</span>
                    <strong className="text-[var(--cobalt)]">{bessResult.dailyGridImportKwh.toLocaleString('en-US')} kWh</strong>
                  </div>
                  <div className="rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
                    <span className="block text-[8px] uppercase text-[var(--muted)]">{copy.auditBessDis}</span>
                    <strong className="text-[var(--emerald-bright)]">{bessResult.dailyBessDischargedKwh.toLocaleString('en-US')} kWh</strong>
                  </div>
                  <div className="rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1.5">
                    <span className="block text-[8px] uppercase text-[var(--muted)]">{copy.auditSoc}</span>
                    <strong className="text-[var(--violet)]">
                      {bessInput.bessCapacityKwh > 0
                        ? `${bessResult.minSocPct.toFixed(0)}%-${bessResult.maxSocPct.toFixed(0)}%`
                        : 'OFF'}
                    </strong>
                  </div>
                  <div className="rounded-[3px] border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] px-2 py-1.5">
                    <span className="block text-[8px] uppercase text-[var(--emerald-bright)]">{copy.auditBalance}</span>
                    <strong className="text-[var(--emerald-bright)]">
                      {bessResult.energyBalanceResidualKwh.toFixed(3)} kWh
                    </strong>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default ReliabilityEnergyLab;
