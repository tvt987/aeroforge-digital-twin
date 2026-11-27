import { useEffect, useMemo, useState } from 'react';
import {
  applyCncOffsetAutoCompensation,
  DEFAULT_SPC_SIMULATION_OPTIONS,
  runSpcSimulation,
  SPC_THERMAL_EXPANSION_PRESET_UM,
  SPC_TOOL_WEAR_PRESET_UM,
} from '../engines/spcQualityEngine';
import type { Lang, SpcCapabilityStatus, SpcSimulationOptions } from '../types/factory';
import {
  AlertIcon,
  ResetIcon,
  ShieldCheckIcon,
  SpcChartIcon,
  ThermalIcon,
  WrenchIcon,
} from './Icons';

interface SpcSummaryTelemetry {
  cpk: number;
  inControl: boolean;
  violationCount: number;
}

interface SpcQualityLabProps {
  lang: Lang;
  onSummaryChange?: (summary: SpcSummaryTelemetry) => void;
}

const SPC_COPY = {
  en: {
    eyebrow: 'SIX SIGMA STATISTICAL PROCESS CONTROL // ISO 7870-2',
    title: 'Optical Metrology X-Bar & R Control Chart + Cp / Cpk Capability Lab',
    desc: 'Monitors CNC precision bore tolerances (Target 25.000 mm +/- 0.025 mm) across 30 live production batches (n=5 samples/batch). Inject Tool Wear Drift or Spindle Thermal Expansion to observe Western Electric / Nelson violations and execute 1-click CNC G10 offset compensation.',
    injectWear: 'Inject Tool Wear Drift (+18 um)',
    wearActive: 'Tool Wear Drift Active (+18 um)',
    injectThermal: 'Inject Spindle Thermal (+16 um)',
    thermalActive: 'Thermal Expansion Active (+16 um)',
    autoCompensate: 'CNC Offset Auto-Compensation',
    specLabel: 'NOMINAL SPEC',
    cpLabel: 'Process Potential (Cp)',
    cpkLabel: 'Process Capability (Cpk)',
    sigmaLabel: 'Sigma Level',
    dpmoLabel: 'Expected DPMO',
    grandMeanLabel: 'Grand Mean (X-Bar-Bar)',
    avgRangeLabel: 'Mean Range (R-Bar)',
    xbarTitle: 'X-Bar Subgroup Mean Control Chart (30 Batches, n = 5)',
    rChartTitle: 'R-Chart Subgroup Dispersion (Micron Spread)',
    batchInspector: 'SELECTED BATCH OPTICAL MICROMETER READINGS',
    weTitle: 'Western Electric & Nelson Out-of-Control Detection',
    inControlTitle: 'Process Statistically In-Control (0 Rule Violations)',
    inControlDesc:
      'All 30 batches reside within +/-3 sigma control boundaries with zero sustained mean shift or monotonic tool-wear drift. Capability exceeds Six Sigma industrial threshold (Cpk >= 1.50).',
    controlsTitle: 'CNC DISTURBANCE & OFFSET SIMULATOR',
    wearSlider: 'Carbide Tool Wear Drift (um)',
    thermalSlider: 'Spindle Thermal Expansion (um)',
    manualOffsetSlider: 'Manual CNC G10 Offset (um)',
    macroReady: 'NEXT CNC OFFSET COMMAND',
    lastCompensated: 'LAST EXECUTED CNC OFFSET MACRO',
    oocCountLabel: 'OUT-OF-CONTROL POINTS',
    yieldLabel: 'Projected Yield',
    statusMap: {
      'world-class': 'WORLD-CLASS (>=1.67)',
      capable: 'CAPABLE (>=1.33)',
      marginal: 'MARGINAL (1.00-1.32)',
      incapable: 'INCAPABLE (<1.00)',
    } as Record<SpcCapabilityStatus, string>,
  },
  vi: {
    eyebrow: 'KIỂM SOÁT QUÁ TRÌNH THỐNG KÊ SIX SIGMA // ISO 7870-2',
    title: 'Biểu Đồ Kiểm Soát X-Bar & R + Phòng Lab Năng Lực Quy Trình Cp / Cpk',
    desc: 'Giám sát dung sai quang học CNC cấp micron (Chuẩn 25.000 mm +/- 0.025 mm) trên 30 lô sản xuất trực tuyến (n=5 mẫu/lô). Giả lập Mòn Dao hoặc Giãn Nở Nhiệt Trục Chính để quan sát cảnh báo Western Electric / Nelson và bù trừ CNC G10 chỉ với 1 lần nhấn.',
    injectWear: 'Giả Lập Mòn Dao (+18 um)',
    wearActive: 'Đang Mòn Dao (+18 um)',
    injectThermal: 'Giả Lập Giãn Nở Nhiệt (+16 um)',
    thermalActive: 'Đang Giãn Nở Nhiệt (+16 um)',
    autoCompensate: 'Tự Động Bù Offset CNC (G10)',
    specLabel: 'DUNG SAI CHUẨN',
    cpLabel: 'Tiềm Năng Quy Trình (Cp)',
    cpkLabel: 'Năng Lực Thực Tế (Cpk)',
    sigmaLabel: 'Mức Sigma',
    dpmoLabel: 'Lỗi Dự Kiến (DPMO)',
    grandMeanLabel: 'Trung Bình Tổng (X-Bar-Bar)',
    avgRangeLabel: 'Biên Độ TB (R-Bar)',
    xbarTitle: 'Biểu Đồ Kiểm Soát Trung Bình Lô X-Bar (30 Lô, n = 5)',
    rChartTitle: 'Biểu Đồ Biên Độ Phân Tán Lô R-Chart (Micron)',
    batchInspector: 'KẾT QUẢ ĐO QUANG HỌC MICROMETER CỦA LÔ ĐÃ CHỌN',
    weTitle: 'Phát Hiện Mất Kiểm Soát Chuẩn Western Electric & Nelson',
    inControlTitle: 'Quy Trình Ổn Định Trong Kiểm Soát (0 Vi Phạm)',
    inControlDesc:
      'Toàn bộ 30 lô nằm gọn trong vùng kiểm soát +/-3 sigma, không có chuỗi lệch tâm hay xu hướng trượt mòn dao đơn điệu. Năng lực đạt chuẩn công nghiệp (Cpk >= 1.50).',
    controlsTitle: 'BỘ GIẢ LẬP NHIỄU CNC & BÙ OFFSET',
    wearSlider: 'Độ Trượt Mòn Dao Hợp Kim (um)',
    thermalSlider: 'Giãn Nở Nhiệt Trục Chính (um)',
    manualOffsetSlider: 'Bù Offset G10 Thủ Công (um)',
    macroReady: 'LỆNH BÙ OFFSET CNC ĐỀ XUẤT',
    lastCompensated: 'LỆNH BÙ CNC VỪA THỰC THI',
    oocCountLabel: 'ĐIỂM VƯỢT NGƯỠNG',
    yieldLabel: 'Tỷ Lệ Đạt Dự Kiến',
    statusMap: {
      'world-class': 'ĐẲNG CẤP (>=1.67)',
      capable: 'ĐẠT CHUẨN (>=1.33)',
      marginal: 'CẬN NGƯỠNG (1.00-1.32)',
      incapable: 'KHÔNG ĐẠT (<1.00)',
    } as Record<SpcCapabilityStatus, string>,
  },
} as const;

function capabilityBadgeClass(status: SpcCapabilityStatus): string {
  if (status === 'world-class') {
    return 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)]';
  }
  if (status === 'capable') {
    return 'border-[var(--cobalt)] bg-[var(--cobalt-soft)] text-[var(--cobalt)]';
  }
  if (status === 'marginal') {
    return 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber-bright)]';
  }
  return 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]';
}

export function SpcQualityLab({ lang, onSummaryChange }: SpcQualityLabProps) {
  const copy = SPC_COPY[lang];
  const [options, setOptions] = useState<SpcSimulationOptions>(DEFAULT_SPC_SIMULATION_OPTIONS);
  const [selectedBatchNumber, setSelectedBatchNumber] = useState<number>(30);
  const [lastCompensationLog, setLastCompensationLog] = useState<{
    gcode: string;
    previousCpk: number;
    appliedOffsetMm: number;
  } | null>(null);

  const analysis = useMemo(() => runSpcSimulation(options), [options]);

  useEffect(() => {
    onSummaryChange?.({
      cpk: analysis.cpk,
      inControl: analysis.inControl,
      violationCount: analysis.violations.length,
    });
  }, [analysis.cpk, analysis.inControl, analysis.violations.length, onSummaryChange]);

  const wearActive = options.toolWearDriftUm >= SPC_TOOL_WEAR_PRESET_UM;
  const thermalActive = options.spindleThermalUm >= SPC_THERMAL_EXPANSION_PRESET_UM;
  const needsCompensation =
    !analysis.inControl ||
    analysis.cpk < 1.5 ||
    options.toolWearDriftUm > 0 ||
    options.spindleThermalUm > 0 ||
    options.cncOffsetCompensationUm !== 0;

  const selectedBatch =
    analysis.batches.find((b) => b.batchNumber === selectedBatchNumber) ??
    analysis.batches[analysis.batches.length - 1];

  const oocBatchCount = analysis.batches.filter((b) => b.outOfControl).length;

  const handleToggleWearDrift = () => {
    setLastCompensationLog(null);
    setOptions((prev) => ({
      ...prev,
      toolWearDriftUm: prev.toolWearDriftUm >= SPC_TOOL_WEAR_PRESET_UM ? 0 : SPC_TOOL_WEAR_PRESET_UM,
    }));
  };

  const handleToggleThermalExpansion = () => {
    setLastCompensationLog(null);
    setOptions((prev) => ({
      ...prev,
      spindleThermalUm:
        prev.spindleThermalUm >= SPC_THERMAL_EXPANSION_PRESET_UM
          ? 0
          : SPC_THERMAL_EXPANSION_PRESET_UM,
    }));
  };

  const handleAutoCompensate = () => {
    const prevCpk = analysis.cpk;
    const comp = applyCncOffsetAutoCompensation(options, analysis);
    setOptions(comp.nextOptions);
    setLastCompensationLog({
      gcode: comp.gcodeCommand,
      previousCpk: prevCpk,
      appliedOffsetMm: comp.appliedOffsetMm,
    });
  };

  // X-Bar Control Chart SVG Geometry (viewBox 760 x 244)
  const xW = 760;
  const xH = 244;
  const xPadL = 62;
  const xPadR = 54;
  const xPadT = 20;
  const xPadB = 28;
  const xPlotW = xW - xPadL - xPadR;
  const xPlotH = xH - xPadT - xPadB;

  const minYVal = Math.min(
    analysis.lslMm - 0.002,
    analysis.lclXMm - 0.002,
    ...analysis.batches.map((b) => b.xBarMm - 0.002),
  );
  const maxYVal = Math.max(
    analysis.uslMm + 0.002,
    analysis.uclXMm + 0.002,
    ...analysis.batches.map((b) => b.xBarMm + 0.002),
  );
  const ySpan = Math.max(0.01, maxYVal - minYVal);

  const xForBatch = (idx: number) =>
    xPadL + (analysis.batches.length > 1 ? (idx / (analysis.batches.length - 1)) * xPlotW : 0);
  const yForMm = (mm: number) => xPadT + xPlotH - ((mm - minYVal) / ySpan) * xPlotH;

  const xBarPolyline = analysis.batches
    .map((b, idx) => `${xForBatch(idx).toFixed(1)},${yForMm(b.xBarMm).toFixed(1)}`)
    .join(' ');

  const yUsl = yForMm(analysis.uslMm);
  const yLsl = yForMm(analysis.lslMm);
  const yUcl = yForMm(analysis.uclXMm);
  const yCl = yForMm(analysis.grandMeanMm);
  const yLcl = yForMm(analysis.lclXMm);

  // R-Chart SVG Geometry (viewBox 760 x 116)
  const rW = 760;
  const rH = 116;
  const rPadL = 62;
  const rPadR = 54;
  const rPadT = 14;
  const rPadB = 22;
  const rPlotW = rW - rPadL - rPadR;
  const rPlotH = rH - rPadT - rPadB;
  const rMaxVal = Math.max(analysis.uclRMm * 1.15, ...analysis.batches.map((b) => b.rangeMm * 1.15));
  const yForRange = (r: number) => rPadT + rPlotH - (Math.min(r, rMaxVal) / rMaxVal) * rPlotH;
  const rPolyline = analysis.batches
    .map((b, idx) => `${(rPadL + (idx / Math.max(1, analysis.batches.length - 1)) * rPlotW).toFixed(1)},${yForRange(b.rangeMm).toFixed(1)}`)
    .join(' ');

  return (
    <section
      id="spc-quality"
      data-testid="spc-quality-section"
      className="border-b border-[var(--border)] bg-[var(--bg)] px-4 py-8 sm:px-6"
    >
      <div className="mx-auto max-w-[1360px]">
        {/* Engineering Sheet Section Header */}
        <div className="mb-5 flex flex-col justify-between gap-3 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-end">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-[2px] bg-[var(--cobalt)] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold tracking-wider text-[var(--on-cobalt)]">
                SEC-05
              </span>
              <span className="font-mono-tech text-[11px] font-bold uppercase tracking-widest text-[var(--cobalt)]">
                {copy.eyebrow}
              </span>
            </div>
            <h2 className="font-display mt-1.5 text-xl font-bold tracking-tight text-[var(--ink)] md:text-2xl">
              {copy.title}
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-[var(--ink-secondary)]">
              {copy.desc}
            </p>
          </div>

          {/* Primary SPC Disturbance Injectors & CNC Auto-Compensation Toolbar */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="spc-inject-wear-btn"
              aria-pressed={wearActive}
              onClick={handleToggleWearDrift}
              className={`inline-flex items-center gap-1.5 rounded-[4px] border px-3 py-2 font-mono-tech text-[11px] font-bold transition-colors cursor-pointer ${
                wearActive
                  ? 'border-[var(--crimson)] bg-[var(--crimson)] text-[var(--on-crimson)]'
                  : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--crimson)] hover:text-[var(--crimson-bright)]'
              }`}
            >
              <WrenchIcon className="h-3.5 w-3.5" />
              {wearActive ? copy.wearActive : copy.injectWear}
            </button>

            <button
              type="button"
              data-testid="spc-inject-thermal-btn"
              aria-pressed={thermalActive}
              onClick={handleToggleThermalExpansion}
              className={`inline-flex items-center gap-1.5 rounded-[4px] border px-3 py-2 font-mono-tech text-[11px] font-bold transition-colors cursor-pointer ${
                thermalActive
                  ? 'border-[var(--amber)] bg-[var(--amber)] text-[var(--on-amber)]'
                  : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink)] hover:border-[var(--amber)] hover:text-[var(--amber-bright)]'
              }`}
            >
              <ThermalIcon className="h-3.5 w-3.5" />
              {thermalActive ? copy.thermalActive : copy.injectThermal}
            </button>

            <button
              type="button"
              data-testid="spc-auto-compensate-btn"
              onClick={handleAutoCompensate}
              className={`inline-flex items-center gap-1.5 rounded-[4px] border px-3.5 py-2 font-mono-tech text-[11px] font-bold transition-colors cursor-pointer ${
                needsCompensation
                  ? 'border-[var(--emerald)] bg-[var(--emerald)] text-[var(--on-emerald)] hover:opacity-95'
                  : 'border-[var(--border)] bg-[var(--surface-elevated)] text-[var(--ink-secondary)] hover:border-[var(--emerald)]'
              }`}
            >
              <ResetIcon className="h-3.5 w-3.5" />
              {copy.autoCompensate}
            </button>
          </div>
        </div>

        {/* Live Six Sigma Capability KPI Strip (6-Column Instrument Bar) */}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-3 font-mono-tech">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.specLabel}
            </span>
            <span className="mt-1 block text-base font-bold text-[var(--ink)]">
              {analysis.targetMm.toFixed(3)} mm
            </span>
            <span className="text-[10px] text-[var(--ink-secondary)]">
              +/- {analysis.toleranceMm.toFixed(3)} mm · {analysis.partNumber}
            </span>
          </div>

          <div className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-3 font-mono-tech">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.cpLabel}
            </span>
            <span
              data-testid="spc-cp-val"
              className={`mt-1 block text-xl font-bold ${
                analysis.cp >= 1.33 ? 'text-[var(--cobalt)]' : 'text-[var(--amber-bright)]'
              }`}
            >
              {analysis.cp.toFixed(2)}
            </span>
            <span className="text-[10px] text-[var(--muted)]">
              Pp {analysis.pp.toFixed(2)} · 6s spread
            </span>
          </div>

          <div
            className={`rounded-[6px] border border-l-[3px] p-3 font-mono-tech ${
              analysis.cpk < 1.0
                ? 'border-[var(--crimson)] border-l-[var(--crimson)] bg-[var(--crimson-soft)]'
                : analysis.cpk < 1.33
                  ? 'border-[var(--amber)] border-l-[var(--amber)] bg-[var(--amber-soft)]'
                  : 'border-[var(--emerald)] border-l-[var(--emerald)] bg-[var(--surface)]'
            }`}
          >
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.cpkLabel}
            </span>
            <span
              data-testid="spc-cpk-val"
              className={`mt-1 block text-xl font-bold ${
                analysis.cpk < 1.0
                  ? 'text-[var(--crimson-bright)]'
                  : analysis.cpk < 1.33
                    ? 'text-[var(--amber-bright)]'
                    : 'text-[var(--emerald-bright)]'
              }`}
            >
              {analysis.cpk.toFixed(2)}
            </span>
            <span
              data-testid="spc-capability-badge"
              className={`mt-0.5 inline-block rounded-[2px] border px-1.5 py-0.5 text-[9px] font-bold ${capabilityBadgeClass(analysis.capabilityStatus)}`}
            >
              {copy.statusMap[analysis.capabilityStatus]}
            </span>
          </div>

          <div className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-3 font-mono-tech">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.sigmaLabel}
            </span>
            <span
              data-testid="spc-sigma-val"
              className={`mt-1 block text-xl font-bold ${
                analysis.sigmaLevel >= 4.5
                  ? 'text-[var(--emerald-bright)]'
                  : analysis.sigmaLevel >= 3.0
                    ? 'text-[var(--amber-bright)]'
                    : 'text-[var(--crimson-bright)]'
              }`}
            >
              {analysis.sigmaLevel.toFixed(2)} sigma
            </span>
            <span className="text-[10px] text-[var(--muted)]">
              {copy.yieldLabel}: {analysis.yieldPct.toFixed(3)}%
            </span>
          </div>

          <div className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-3 font-mono-tech">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.dpmoLabel}
            </span>
            <span
              data-testid="spc-dpmo-val"
              className={`mt-1 block text-xl font-bold ${
                analysis.expectedDpmo > 1000
                  ? 'text-[var(--crimson-bright)]'
                  : analysis.expectedDpmo > 60
                    ? 'text-[var(--amber-bright)]'
                    : 'text-[var(--emerald-bright)]'
              }`}
            >
              {analysis.expectedDpmo.toLocaleString('en-US', { maximumFractionDigits: 1 })}
            </span>
            <span className="text-[10px] text-[var(--muted)]">
              defects / 10^6 ops
            </span>
          </div>

          <div className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-3 font-mono-tech">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.grandMeanLabel}
            </span>
            <span className="mt-1 block text-base font-bold text-[var(--ink)]">
              {analysis.grandMeanMm.toFixed(4)} mm
            </span>
            <span className="text-[10px] text-[var(--muted)]">
              {copy.avgRangeLabel}: {(analysis.averageRangeMm * 1000).toFixed(1)} um
            </span>
          </div>
        </div>

        {/* Main 12-Column Engineering Workspace: Interactive X-Bar & R Charts (8 cols) + Alerts & Disturbance Sliders (4 cols) */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Left 8 cols: Interactive SVG X-Bar & R Control Charts */}
          <div className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <SpcChartIcon className="h-4 w-4 text-[var(--cobalt)]" />
                <div>
                  <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                    {copy.xbarTitle}
                  </h3>
                  <p className="font-mono-tech text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    UCL {analysis.uclXMm.toFixed(4)} · CL {analysis.grandMeanMm.toFixed(4)} · LCL {analysis.lclXMm.toFixed(4)} mm
                  </p>
                </div>
              </div>

              <span
                data-testid="spc-ooc-badge"
                className={`rounded-[3px] border px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase ${
                  analysis.inControl
                    ? 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)]'
                    : 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]'
                }`}
              >
                {copy.oocCountLabel}: {oocBatchCount} / {analysis.batchCount}
              </span>
            </div>

            <div className="space-y-3 p-4">
              {/* Interactive X-Bar Control Chart SVG */}
              <div className="overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                <svg
                  data-testid="spc-xbar-chart"
                  viewBox={`0 0 ${xW} ${xH}`}
                  className="h-56 w-full"
                  role="img"
                  aria-label="Six Sigma X-Bar Optical Inspection Control Chart across 30 batches"
                >
                  {/* +/-3 sigma control envelope shaded band */}
                  <rect
                    x={xPadL}
                    y={Math.min(yUcl, yLcl)}
                    width={xPlotW}
                    height={Math.abs(yLcl - yUcl)}
                    fill="var(--cobalt)"
                    fillOpacity="0.06"
                  />

                  {/* Spec Limits USL / LSL (Amber dashed) */}
                  {[
                    { y: yUsl, label: `USL ${analysis.uslMm.toFixed(3)}`, color: 'var(--amber)' },
                    { y: yLsl, label: `LSL ${analysis.lslMm.toFixed(3)}`, color: 'var(--amber)' },
                  ].map((spec) => (
                    <g key={spec.label}>
                      <line
                        x1={xPadL}
                        y1={spec.y}
                        x2={xPadL + xPlotW}
                        y2={spec.y}
                        stroke={spec.color}
                        strokeWidth="1.2"
                        strokeDasharray="5 3"
                      />
                      <text
                        x={xPadL + xPlotW + 4}
                        y={spec.y + 3}
                        fill={spec.color}
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {spec.label.split(' ')[0]}
                      </text>
                      <text
                        x={xPadL - 5}
                        y={spec.y + 3}
                        textAnchor="end"
                        fill="var(--muted)"
                        fontSize="8.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {spec.label.split(' ')[1]}
                      </text>
                    </g>
                  ))}

                  {/* Control Limits UCL / LCL (Crimson dotted) */}
                  {[
                    { y: yUcl, tag: 'UCL', val: analysis.uclXMm },
                    { y: yLcl, tag: 'LCL', val: analysis.lclXMm },
                  ].map((lim) => (
                    <g key={lim.tag}>
                      <line
                        x1={xPadL}
                        y1={lim.y}
                        x2={xPadL + xPlotW}
                        y2={lim.y}
                        stroke="var(--crimson)"
                        strokeWidth="1.3"
                        strokeDasharray="3 2"
                      />
                      <text
                        x={xPadL + xPlotW + 4}
                        y={lim.y + 3}
                        fill="var(--crimson-bright)"
                        fontSize="8.5"
                        fontWeight="700"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {lim.tag}
                      </text>
                      <text
                        x={xPadL - 5}
                        y={lim.y + 3}
                        textAnchor="end"
                        fill="var(--crimson-bright)"
                        fontSize="8.2"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {lim.val.toFixed(4)}
                      </text>
                    </g>
                  ))}

                  {/* Centerline CL (Emerald solid) */}
                  <line
                    x1={xPadL}
                    y1={yCl}
                    x2={xPadL + xPlotW}
                    y2={yCl}
                    stroke="var(--emerald)"
                    strokeWidth="1.5"
                  />
                  <text
                    x={xPadL + xPlotW + 4}
                    y={yCl + 3}
                    fill="var(--emerald-bright)"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    CL
                  </text>
                  <text
                    x={xPadL - 5}
                    y={yCl + 3}
                    textAnchor="end"
                    fill="var(--emerald-bright)"
                    fontSize="8.2"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {analysis.grandMeanMm.toFixed(4)}
                  </text>

                  {/* Batch X-Axis Grid Ticks */}
                  {[1, 5, 10, 15, 20, 25, 30].map((bn) => {
                    const cx = xForBatch(bn - 1);
                    return (
                      <g key={bn}>
                        <line
                          x1={cx}
                          y1={xPadT}
                          x2={cx}
                          y2={xPadT + xPlotH}
                          stroke="var(--border)"
                          strokeWidth="0.7"
                        />
                        <text
                          x={cx}
                          y={xH - 8}
                          textAnchor="middle"
                          fill="var(--muted)"
                          fontSize="9"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          B{bn}
                        </text>
                      </g>
                    );
                  })}

                  {/* X-Bar Trend Polyline */}
                  <polyline
                    points={xBarPolyline}
                    fill="none"
                    stroke="var(--cobalt)"
                    strokeWidth="1.9"
                    strokeLinejoin="round"
                  />

                  {/* Interactive Batch Nodes (Red Out-of-Control Dots vs Cobalt Nominal Dots) */}
                  {analysis.batches.map((b, idx) => {
                    const cx = xForBatch(idx);
                    const cy = yForMm(b.xBarMm);
                    const isSelected = b.batchNumber === selectedBatch.batchNumber;
                    return (
                      <g
                        key={b.batchNumber}
                        className="cursor-pointer"
                        onClick={() => setSelectedBatchNumber(b.batchNumber)}
                      >
                        {b.outOfControl && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={8}
                            fill="var(--crimson)"
                            fillOpacity="0.22"
                          />
                        )}
                        {isSelected && (
                          <circle
                            cx={cx}
                            cy={cy}
                            r={9}
                            fill="none"
                            stroke="var(--ink)"
                            strokeWidth="1.2"
                            strokeDasharray="2 2"
                          />
                        )}
                        <circle
                          data-testid={b.outOfControl ? 'spc-ooc-dot' : 'spc-nominal-dot'}
                          cx={cx}
                          cy={cy}
                          r={b.outOfControl ? 4.4 : 3.2}
                          fill={b.outOfControl ? 'var(--crimson)' : 'var(--cobalt)'}
                          stroke="var(--surface)"
                          strokeWidth="1.2"
                        >
                          <title>
                            {`Batch #${b.batchNumber}: X-Bar=${b.xBarMm.toFixed(4)} mm, R=${(b.rangeMm * 1000).toFixed(1)} um${b.violatedRules.length > 0 ? ` [${b.violatedRules.join(', ')}]` : ''}`}
                          </title>
                        </circle>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Compact Subgroup Range (R-Chart) SVG */}
              <div className="overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                <div className="mb-1 flex items-center justify-between px-1 font-mono-tech text-[9px] font-bold uppercase text-[var(--muted)]">
                  <span>{copy.rChartTitle}</span>
                  <span>
                    UCL-R {(analysis.uclRMm * 1000).toFixed(1)} um · R-Bar {(analysis.averageRangeMm * 1000).toFixed(1)} um
                  </span>
                </div>
                <svg
                  viewBox={`0 0 ${rW} ${rH}`}
                  className="h-24 w-full"
                  role="img"
                  aria-label="Subgroup Range R-Chart across 30 production batches"
                >
                  <line
                    x1={rPadL}
                    y1={yForRange(analysis.uclRMm)}
                    x2={rPadL + rPlotW}
                    y2={yForRange(analysis.uclRMm)}
                    stroke="var(--crimson)"
                    strokeWidth="1.1"
                    strokeDasharray="3 2"
                  />
                  <text
                    x={rPadL - 5}
                    y={yForRange(analysis.uclRMm) + 3}
                    textAnchor="end"
                    fill="var(--crimson-bright)"
                    fontSize="8.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {(analysis.uclRMm * 1000).toFixed(1)}um
                  </text>
                  <text
                    x={rPadL + rPlotW + 4}
                    y={yForRange(analysis.uclRMm) + 3}
                    fill="var(--crimson-bright)"
                    fontSize="8"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    UCL-R
                  </text>

                  <line
                    x1={rPadL}
                    y1={yForRange(analysis.averageRangeMm)}
                    x2={rPadL + rPlotW}
                    y2={yForRange(analysis.averageRangeMm)}
                    stroke="var(--emerald)"
                    strokeWidth="1.2"
                  />
                  <text
                    x={rPadL - 5}
                    y={yForRange(analysis.averageRangeMm) + 3}
                    textAnchor="end"
                    fill="var(--emerald-bright)"
                    fontSize="8.5"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    {(analysis.averageRangeMm * 1000).toFixed(1)}um
                  </text>
                  <text
                    x={rPadL + rPlotW + 4}
                    y={yForRange(analysis.averageRangeMm) + 3}
                    fill="var(--emerald-bright)"
                    fontSize="8"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    R-BAR
                  </text>

                  <polyline
                    points={rPolyline}
                    fill="none"
                    stroke="var(--amber)"
                    strokeWidth="1.7"
                    strokeLinejoin="round"
                  />
                  {analysis.batches.map((b, idx) => {
                    const cx = rPadL + (idx / Math.max(1, analysis.batches.length - 1)) * rPlotW;
                    const cy = yForRange(b.rangeMm);
                    return (
                      <circle
                        key={b.batchNumber}
                        cx={cx}
                        cy={cy}
                        r={b.rangeMm > analysis.uclRMm ? 3.8 : 2.4}
                        fill={b.rangeMm > analysis.uclRMm ? 'var(--crimson)' : 'var(--amber)'}
                      />
                    );
                  })}
                </svg>
              </div>

              {/* Selected Subgroup Batch Optical Inspection Strip */}
              <div className="rounded-[4px] border border-[var(--border)] bg-[var(--surface-elevated)] px-3 py-2.5 font-mono-tech">
                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
                  <span className="font-bold uppercase tracking-wider text-[var(--muted)]">
                    {copy.batchInspector} · BATCH #{selectedBatch.batchNumber}
                  </span>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-bold text-[var(--ink)]">
                      X-Bar: {selectedBatch.xBarMm.toFixed(4)} mm
                    </span>
                    <span className="font-bold text-[var(--amber-bright)]">
                      R: {(selectedBatch.rangeMm * 1000).toFixed(1)} um
                    </span>
                    {selectedBatch.violatedRules.map((rule) => (
                      <span
                        key={rule}
                        className="rounded-[2px] bg-[var(--crimson)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--on-crimson)]"
                      >
                        {rule}
                      </span>
                    ))}
                  </div>
                </div>
                <div className="mt-2 grid grid-cols-5 gap-1.5 text-center text-[10px]">
                  {selectedBatch.samples.map((val, idx) => (
                    <div
                      key={idx}
                      className="rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1"
                    >
                      <span className="block text-[8px] text-[var(--muted)]">S{idx + 1}</span>
                      <span className="font-bold text-[var(--ink)]">{val.toFixed(4)}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Right 4 cols: Western Electric Alerts + Disturbance Sliders + CNC Offset Macro */}
          <div className="flex flex-col gap-4 lg:col-span-4">
            {/* Western Electric & Nelson Rule Engine */}
            <div
              data-testid="spc-we-alerts"
              className="overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]"
            >
              <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
                <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--ink)]">
                  {copy.weTitle}
                </span>
                <span
                  data-testid="spc-violation-count"
                  className={`rounded-[2px] border px-1.5 py-0.5 font-mono-tech text-[9px] font-bold ${
                    analysis.violations.length > 0
                      ? 'border-[var(--crimson)] bg-[var(--crimson)] text-[var(--on-crimson)]'
                      : 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)]'
                  }`}
                >
                  {analysis.violations.length} ALERTS
                </span>
              </div>

              <div className="space-y-2.5 p-3.5">
                {analysis.violations.length === 0 ? (
                  <div
                    data-testid="spc-in-control-banner"
                    className="flex items-start gap-2.5 rounded-[4px] border border-l-[3px] border-[var(--emerald)]/40 border-l-[var(--emerald)] bg-[var(--emerald-soft)] p-3"
                  >
                    <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--emerald-bright)]" />
                    <div>
                      <p className="font-display text-xs font-bold text-[var(--emerald-bright)]">
                        {copy.inControlTitle}
                      </p>
                      <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                        {copy.inControlDesc}
                      </p>
                    </div>
                  </div>
                ) : (
                  analysis.violations.map((v) => (
                    <div
                      key={v.ruleCode}
                      data-testid={`spc-rule-alert-${v.ruleCode}`}
                      className={`rounded-[4px] border border-l-[3px] p-2.5 ${
                        v.severity === 'critical'
                          ? 'border-[var(--crimson)]/60 border-l-[var(--crimson)] bg-[var(--crimson-soft)]'
                          : 'border-[var(--amber)]/60 border-l-[var(--amber)] bg-[var(--amber-soft)]'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-mono-tech text-[10px]">
                        <span className="inline-flex items-center gap-1 font-bold text-[var(--crimson-bright)]">
                          <AlertIcon className="h-3 w-3" />
                          {v.ruleCode}
                        </span>
                        <span className="text-[9px] font-bold text-[var(--muted)]">
                          {v.batchNumbers.length} BATCHES
                        </span>
                      </div>
                      <p className="font-display mt-1 text-xs font-bold text-[var(--ink)]">
                        {lang === 'vi' ? v.ruleNameVi : v.ruleNameEn}
                      </p>
                      <p className="mt-0.5 text-[11px] text-[var(--ink-secondary)]">
                        {lang === 'vi' ? v.descriptionVi : v.descriptionEn}
                      </p>
                    </div>
                  ))
                )}

                {lastCompensationLog && (
                  <div
                    data-testid="spc-compensation-confirmation"
                    className="rounded-[4px] border border-[var(--emerald)] bg-[var(--bg-subtle)] p-2.5 font-mono-tech text-[10px]"
                  >
                    <span className="block text-[9px] font-bold uppercase text-[var(--emerald-bright)]">
                      {copy.lastCompensated}
                    </span>
                    <code className="mt-1 block font-bold text-[var(--ink)]">
                      {lastCompensationLog.gcode}
                    </code>
                    <span className="mt-0.5 block text-[var(--ink-secondary)]">
                      Cpk {lastCompensationLog.previousCpk.toFixed(2)} -&gt; {analysis.cpk.toFixed(2)} · Offset{' '}
                      {(lastCompensationLog.appliedOffsetMm * 1000).toFixed(1)} um
                    </span>
                  </div>
                )}
              </div>
            </div>

            {/* Precision Disturbance & CNC G10 Offset Controls */}
            <div className="flex-1 overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]">
              <div className="border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
                <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--cobalt)]">
                  {copy.controlsTitle}
                </span>
              </div>

              <div className="space-y-3.5 p-4 font-mono-tech text-xs">
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <label htmlFor="spc-wear-slider" className="font-semibold text-[var(--ink-secondary)]">
                      {copy.wearSlider}
                    </label>
                    <span className="font-bold text-[var(--crimson-bright)]">
                      +{options.toolWearDriftUm} um
                    </span>
                  </div>
                  <input
                    id="spc-wear-slider"
                    data-testid="spc-wear-slider"
                    type="range"
                    min={0}
                    max={25}
                    step={1}
                    value={options.toolWearDriftUm}
                    onChange={(e) => {
                      setLastCompensationLog(null);
                      setOptions((prev) => ({
                        ...prev,
                        toolWearDriftUm: Number(e.target.value),
                      }));
                    }}
                    className="af-slider"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <label htmlFor="spc-thermal-slider" className="font-semibold text-[var(--ink-secondary)]">
                      {copy.thermalSlider}
                    </label>
                    <span className="font-bold text-[var(--amber-bright)]">
                      +{options.spindleThermalUm} um
                    </span>
                  </div>
                  <input
                    id="spc-thermal-slider"
                    data-testid="spc-thermal-slider"
                    type="range"
                    min={0}
                    max={25}
                    step={1}
                    value={options.spindleThermalUm}
                    onChange={(e) => {
                      setLastCompensationLog(null);
                      setOptions((prev) => ({
                        ...prev,
                        spindleThermalUm: Number(e.target.value),
                      }));
                    }}
                    className="af-slider af-slider-amber"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <label htmlFor="spc-offset-slider" className="font-semibold text-[var(--ink-secondary)]">
                      {copy.manualOffsetSlider}
                    </label>
                    <span className="font-bold text-[var(--emerald-bright)]">
                      {options.cncOffsetCompensationUm >= 0 ? '+' : ''}
                      {options.cncOffsetCompensationUm} um
                    </span>
                  </div>
                  <input
                    id="spc-offset-slider"
                    type="range"
                    min={-25}
                    max={25}
                    step={1}
                    value={options.cncOffsetCompensationUm}
                    onChange={(e) =>
                      setOptions((prev) => ({
                        ...prev,
                        cncOffsetCompensationUm: Number(e.target.value),
                      }))
                    }
                    className="af-slider af-slider-emerald"
                  />
                </div>

                {/* Live Computed CNC Wear Offset Macro Readout */}
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2.5">
                  <span className="block text-[9px] font-bold uppercase text-[var(--muted)]">
                    {copy.macroReady}
                  </span>
                  <code className="mt-1 block text-xs font-bold text-[var(--cobalt)]">
                    {analysis.recommendedGCodeOffset}
                  </code>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default SpcQualityLab;
