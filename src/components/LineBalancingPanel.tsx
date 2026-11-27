import { useEffect, useMemo, useState } from 'react';
import { formatCompactVnd, formatUsd } from '../data/i18n';
import {
  analyzeProductionLineBalance,
  autoBalanceBottleneckStation,
  DEFAULT_FACTORY_LINE_STATIONS,
  DEFAULT_LINE_BALANCING_INPUT,
  LINE_MAX_CYCLE_SEC,
  LINE_MIN_CYCLE_SEC,
} from '../engines/lineBalancingEngine';
import type { Lang, LineBalancingInput, LineStationId } from '../types/factory';
import {
  AlertIcon,
  FactoryBalanceIcon,
  ResetIcon,
  ShieldCheckIcon,
  SolarBoltIcon,
} from './Icons';

interface LineBalanceSummaryTelemetry {
  lbePct: number;
  taktCompliant: boolean;
  bottleneckCode: string;
}

interface LineBalancingPanelProps {
  lang: Lang;
  onSummaryChange?: (summary: LineBalanceSummaryTelemetry) => void;
}

const LINE_COPY = {
  en: {
    eyebrow: 'THEORY OF CONSTRAINTS (TOC) // YAMAZUMI LINE BALANCING',
    title: '5-Station Smart Factory Cycle-Time Bottleneck & Throughput Simulator',
    desc: 'Tune individual station cycle times (12-65s) and parallel robot cells (1-3x) across the 5-station automated production line. Identify the exact Theory-of-Constraints bottleneck, visualize Yamazumi balance loss against Takt Time, and auto-balance the constraint with one click.',
    autoBalanceBtn: 'Auto-Balance Bottleneck Station',
    resetBtn: 'Reset Baseline Line',
    taktLabel: 'Customer Takt Time',
    taktOk: 'TAKT COMPLIANT',
    taktFail: 'TAKT VIOLATED',
    bottleneckLabel: 'TOC Bottleneck Station',
    lbeLabel: 'Line Balance Efficiency',
    hourlyLabel: 'Hourly Throughput',
    shiftCapLabel: 'Shift Output vs Target',
    revenueLabel: 'Shift Revenue Capacity',
    yamazumiTitle: 'Yamazumi Effective Cycle-Time vs Takt Time Chart (sec/unit)',
    yamazumiSub: 'SHADED CAP = IDLE BALANCE LOSS · DASHED LINE = CUSTOMER TAKT CEILING',
    stationConfigTitle: '5-STATION PRODUCTION LINE CONFIGURATOR',
    demandControlTitle: 'SHIFT DEMAND & TAKT CONTROLS',
    targetDemand: 'Target Shift Demand (units/shift)',
    shiftHours: 'Effective Shift Length (hours)',
    cycleSlider: 'Raw Cycle Time',
    robotsLabel: 'Parallel Robots',
    effectiveLabel: 'Effective',
    utilLabel: 'Util',
    bottleneckTag: 'BOTTLENECK',
    overTaktTag: 'OVER TAKT',
    advisorTitle: 'TOC BOTTLENECK EXPANSION ADVISOR',
    legendEffective: 'Effective Cycle (s)',
    legendBottleneck: 'Bottleneck / Over-Takt',
    legendIdle: 'Balance Loss (Idle)',
    legendTakt: 'Takt Ceiling',
  },
  vi: {
    eyebrow: 'LÝ THUYẾT ĐIỂM NGHẼN (TOC) // CÂN BẰNG CHUYỀN YAMAZUMI',
    title: 'Mô Phỏng Điểm Nghẽn Chu Kỳ 5 Trạm & Tối Ưu Sản Lượng Dây Chuyền',
    desc: 'Điều chỉnh chu kỳ gia công (12-65 giây) và số robot song song (1-3x) trên 5 trạm sản xuất tự động. Xác định chính xác trạm nghẽn cổ chai theo Lý thuyết điểm nghẽn (TOC), trực quan hóa tổn hao cân bằng Yamazumi so với Takt Time và tự động cân bằng chỉ với 1 nút bấm.',
    autoBalanceBtn: 'Tự Động Cân Bằng Trạm Nghẽn',
    resetBtn: 'Khôi Phục Dây Chuyền Gốc',
    taktLabel: 'Chu Kỳ Nhịp Takt',
    taktOk: 'ĐẠT NHỊP TAKT',
    taktFail: 'VƯỢT NHỊP TAKT',
    bottleneckLabel: 'Trạm Nghẽn Cổ Chai',
    lbeLabel: 'Hiệu Suất Cân Bằng (LBE)',
    hourlyLabel: 'Sản Lượng Theo Giờ',
    shiftCapLabel: 'Sản Lượng Ca vs Mục Tiêu',
    revenueLabel: 'Công Suất Doanh Thu Ca',
    yamazumiTitle: 'Biểu Đồ Yamazumi Chu Kỳ Hiệu Dụng vs Đường Takt Time (giây/sp)',
    yamazumiSub: 'VÙNG GẠCH CHÉO = THỜI GIAN CHỜ · ĐƯỜNG ĐỨT NÉT = TRẦN TAKT KHÁCH HÀNG',
    stationConfigTitle: 'CẤU HÌNH 5 TRẠM DÂY CHUYỀN SẢN XUẤT',
    demandControlTitle: 'NHU CẦU CA & THÔNG SỐ TAKT',
    targetDemand: 'Nhu Cầu Mục Tiêu (sp/ca)',
    shiftHours: 'Thời Lượng Ca Sản Xuất (giờ)',
    cycleSlider: 'Chu Kỳ Gốc',
    robotsLabel: 'Robot Song Song',
    effectiveLabel: 'Hiệu Dụng',
    utilLabel: 'Tải',
    bottleneckTag: 'ĐIỂM NGHẼN',
    overTaktTag: 'VƯỢT TAKT',
    advisorTitle: 'KHUYẾN NGHỊ MỞ RỘNG ĐIỂM NGHẼN TOC',
    legendEffective: 'Chu Kỳ Hiệu Dụng (s)',
    legendBottleneck: 'Điểm Nghẽn / Vượt Takt',
    legendIdle: 'Tổn Hao Chờ (Idle)',
    legendTakt: 'Trần Takt Time',
  },
} as const;

export function LineBalancingPanel({ lang, onSummaryChange }: LineBalancingPanelProps) {
  const copy = LINE_COPY[lang];
  const [input, setInput] = useState<LineBalancingInput>(() => ({
    ...DEFAULT_LINE_BALANCING_INPUT,
    stations: DEFAULT_FACTORY_LINE_STATIONS.map((s) => ({ ...s })),
  }));
  const [balanceClicks, setBalanceClicks] = useState<number>(0);

  const result = useMemo(() => analyzeProductionLineBalance(input), [input]);

  useEffect(() => {
    onSummaryChange?.({
      lbePct: result.lineBalanceEfficiencyPct,
      taktCompliant: result.taktCompliant,
      bottleneckCode: result.bottleneckStationCode,
    });
  }, [
    result.lineBalanceEfficiencyPct,
    result.taktCompliant,
    result.bottleneckStationCode,
    onSummaryChange,
  ]);

  const handleUpdateStation = (
    stationId: LineStationId,
    patch: { cycleTimeSec?: number; parallelRobots?: number },
  ) => {
    setInput((prev) => ({
      ...prev,
      stations: prev.stations.map((s) => (s.id === stationId ? { ...s, ...patch } : s)),
    }));
  };

  const handleAutoBalance = () => {
    setInput((prev) => ({
      ...prev,
      stations: autoBalanceBottleneckStation(prev.stations),
    }));
    setBalanceClicks((c) => c + 1);
  };

  const handleReset = () => {
    setInput({
      ...DEFAULT_LINE_BALANCING_INPUT,
      stations: DEFAULT_FACTORY_LINE_STATIONS.map((s) => ({ ...s })),
    });
    setBalanceClicks(0);
  };

  // Interactive SVG Yamazumi Bar Chart geometry (viewBox 760 x 268)
  const yW = 760;
  const yH = 268;
  const padL = 46;
  const padR = 24;
  const padT = 26;
  const padB = 54;
  const plotW = yW - padL - padR;
  const plotH = yH - padT - padB;

  const maxSec = Math.max(
    65,
    Math.ceil(Math.max(result.taktTimeSec, result.bottleneckCycleTimeSec) / 10) * 10 + 10,
  );
  const yForSec = (sec: number) => padT + plotH - (Math.min(sec, maxSec) / maxSec) * plotH;

  const slotW = plotW / result.stations.length;
  const barW = Math.min(86, slotW * 0.56);
  const yTakt = yForSec(result.taktTimeSec);
  const yBottleneck = yForSec(result.bottleneckCycleTimeSec);

  return (
    <section
      id="line-balancing"
      data-testid="line-balancing-section"
      className="cad-grid border-b border-[var(--border)] px-4 py-8 sm:px-6"
    >
      <div className="mx-auto max-w-[1360px]">
        {/* Section Header */}
        <div className="mb-5 flex flex-col justify-between gap-3 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-end">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-[2px] bg-[var(--amber)] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold tracking-wider text-[var(--on-amber)]">
                SEC-06
              </span>
              <span className="font-mono-tech text-[11px] font-bold uppercase tracking-widest text-[var(--amber-bright)]">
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

          {/* 1-Click Auto-Balance & Reset Actions */}
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="line-auto-balance-btn"
              onClick={handleAutoBalance}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--cobalt)] bg-[var(--cobalt)] px-3.5 py-2 font-mono-tech text-xs font-bold text-[var(--on-cobalt)] transition-opacity hover:opacity-95 cursor-pointer"
            >
              <SolarBoltIcon className="h-3.5 w-3.5" />
              {copy.autoBalanceBtn}
            </button>

            <button
              type="button"
              data-testid="line-reset-btn"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] px-3 py-2 font-mono-tech text-xs font-bold text-[var(--ink-secondary)] transition-colors hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
            >
              <ResetIcon className="h-3.5 w-3.5" />
              {copy.resetBtn}
            </button>
          </div>
        </div>

        {/* Live TOC & Throughput KPI Strip (5 Columns) */}
        <div className="mb-4 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          <div className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-3 font-mono-tech">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.taktLabel}
            </span>
            <span
              data-testid="line-takt-val"
              className="mt-1 block text-xl font-bold text-[var(--cobalt)]"
            >
              {result.taktTimeSec.toFixed(1)}s
            </span>
            <span
              data-testid="line-takt-status"
              className={`mt-0.5 inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 text-[9px] font-bold ${
                result.taktCompliant
                  ? 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)]'
                  : 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]'
              }`}
            >
              {result.taktCompliant ? copy.taktOk : copy.taktFail}
            </span>
          </div>

          <div
            className={`rounded-[6px] border border-l-[3px] p-3 font-mono-tech ${
              result.taktCompliant
                ? 'border-[var(--amber)] border-l-[var(--amber)] bg-[var(--surface)]'
                : 'border-[var(--crimson)] border-l-[var(--crimson)] bg-[var(--crimson-soft)]'
            }`}
          >
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.bottleneckLabel}
            </span>
            <span
              data-testid="line-bottleneck-name"
              className={`mt-1 block truncate text-sm font-bold ${
                result.taktCompliant ? 'text-[var(--amber-bright)]' : 'text-[var(--crimson-bright)]'
              }`}
            >
              {result.bottleneckStationCode} ·{' '}
              {lang === 'vi' ? result.bottleneckStationNameVi : result.bottleneckStationNameEn}
            </span>
            <span
              data-testid="line-bottleneck-sec"
              className="mt-0.5 block text-xs font-bold text-[var(--ink)]"
            >
              {result.bottleneckCycleTimeSec.toFixed(1)}s / unit (
              {result.taktDeltaSec > 0 ? `+${result.taktDeltaSec.toFixed(1)}s` : `${result.taktDeltaSec.toFixed(1)}s`} vs Takt)
            </span>
          </div>

          <div className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-3 font-mono-tech">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.lbeLabel}
            </span>
            <span
              data-testid="line-lbe-val"
              className={`mt-1 block text-xl font-bold ${
                result.lineBalanceEfficiencyPct >= 78
                  ? 'text-[var(--emerald-bright)]'
                  : result.lineBalanceEfficiencyPct >= 65
                    ? 'text-[var(--amber-bright)]'
                    : 'text-[var(--crimson-bright)]'
              }`}
            >
              {result.lineBalanceEfficiencyPct.toFixed(1)}%
            </span>
            <span className="text-[10px] text-[var(--muted)]">
              Balance Delay {result.balanceDelayPct.toFixed(1)}%
            </span>
          </div>

          <div className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-3 font-mono-tech">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.hourlyLabel}
            </span>
            <span
              data-testid="line-hourly-units"
              className="mt-1 block text-xl font-bold text-[var(--ink)]"
            >
              {result.hourlyThroughputUnits.toFixed(1)} u/hr
            </span>
            <span className="text-[10px] text-[var(--ink-secondary)]">
              {copy.shiftCapLabel}: <strong>{result.shiftCapacityUnits}</strong> / {input.targetShiftDemandUnits}
            </span>
          </div>

          <div className="rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] p-3 font-mono-tech">
            <span className="block text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {copy.revenueLabel}
            </span>
            <span
              data-testid="line-shift-revenue"
              className="mt-1 block text-lg font-bold text-[var(--emerald-bright)]"
            >
              {formatCompactVnd(result.shiftRevenueCapacityVnd, lang)}
            </span>
            <span className="text-[10px] text-[var(--muted)]">
              {formatUsd(result.shiftRevenueCapacityUsd)} / {input.shiftHours}h shift
            </span>
          </div>
        </div>

        {/* Main Workspace: Yamazumi SVG Chart (7 cols) + Shift Demand & TOC Advisor (5 cols) */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Interactive SVG Yamazumi Bar Chart (7 cols) */}
          <div className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] lg:col-span-7">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <FactoryBalanceIcon className="h-4 w-4 text-[var(--cobalt)]" />
                <div>
                  <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                    {copy.yamazumiTitle}
                  </h3>
                  <p className="font-mono-tech text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                    {copy.yamazumiSub}
                  </p>
                </div>
              </div>

              {balanceClicks > 0 && (
                <span
                  data-testid="line-balanced-badge"
                  className="rounded-[3px] border border-[var(--emerald)] bg-[var(--emerald-soft)] px-2 py-0.5 font-mono-tech text-[9px] font-bold uppercase text-[var(--emerald-bright)]"
                >
                  AUTO-BALANCED x{balanceClicks}
                </span>
              )}
            </div>

            <div className="flex flex-1 flex-col justify-between p-4">
              <div className="overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                <svg
                  data-testid="yamazumi-chart"
                  viewBox={`0 0 ${yW} ${yH}`}
                  className="h-64 w-full"
                  role="img"
                  aria-label="Yamazumi 5-Station Factory Cycle Time vs Takt Time Bar Chart"
                >
                  <defs>
                    <pattern
                      id="yamazumiIdleHatch"
                      width="6"
                      height="6"
                      patternUnits="userSpaceOnUse"
                      patternTransform="rotate(45)"
                    >
                      <line
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="6"
                        stroke="var(--border-strong)"
                        strokeWidth="1.2"
                        strokeOpacity="0.45"
                      />
                    </pattern>
                  </defs>

                  {/* Horizontal Y-Axis Gridlines */}
                  {[0, 15, 30, 45, 60].map((sec) => {
                    if (sec > maxSec) return null;
                    const y = yForSec(sec);
                    return (
                      <g key={sec}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={yW - padR}
                          y2={y}
                          stroke="var(--border)"
                          strokeWidth="0.9"
                        />
                        <text
                          x={padL - 7}
                          y={y + 3}
                          textAnchor="end"
                          fill="var(--muted)"
                          fontSize="9"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {sec}s
                        </text>
                      </g>
                    );
                  })}

                  {/* Station Yamazumi Bars + Idle Balance-Loss Hatched Caps */}
                  {result.stations.map((st, idx) => {
                    const cx = padL + slotW * idx + slotW / 2;
                    const bx = cx - barW / 2;
                    const barTop = yForSec(st.effectiveCycleTimeSec);
                    const barHeight = Math.max(4, padT + plotH - barTop);
                    const idleHeight = Math.max(0, barTop - yBottleneck);

                    const barFill = st.exceedsTakt
                      ? 'var(--crimson)'
                      : st.isBottleneck
                        ? 'var(--amber)'
                        : 'var(--cobalt)';

                    return (
                      <g key={st.id} data-testid={`yamazumi-bar-${st.id}`}>
                        {/* Idle balance loss cap up to Bottleneck ceiling */}
                        {idleHeight > 1 && (
                          <rect
                            x={bx}
                            y={yBottleneck}
                            width={barW}
                            height={idleHeight}
                            fill="url(#yamazumiIdleHatch)"
                            stroke="var(--border-strong)"
                            strokeDasharray="2 2"
                            strokeWidth="0.8"
                          />
                        )}

                        {/* Active Effective Cycle-Time Bar */}
                        <rect
                          x={bx}
                          y={barTop}
                          width={barW}
                          height={barHeight}
                          rx="2"
                          fill={barFill}
                          fillOpacity="0.88"
                        />

                        {/* Parallel Robot Multiplier Strip Inside Bar */}
                        {st.parallelRobots > 1 && (
                          <rect
                            x={bx + 4}
                            y={barTop + 4}
                            width={barW - 8}
                            height={15}
                            rx="2"
                            fill="var(--surface)"
                            fillOpacity="0.92"
                          />
                        )}
                        {st.parallelRobots > 1 && (
                          <text
                            x={cx}
                            y={barTop + 14.5}
                            textAnchor="middle"
                            fill="var(--ink)"
                            fontSize="8.5"
                            fontWeight="700"
                            fontFamily="JetBrains Mono, monospace"
                          >
                            {st.parallelRobots}x CELLS
                          </text>
                        )}

                        {/* Effective Cycle Time Value Above Bar */}
                        <text
                          x={cx}
                          y={barTop - 6}
                          textAnchor="middle"
                          fill={st.exceedsTakt ? 'var(--crimson-bright)' : 'var(--ink)'}
                          fontSize="10.5"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {st.effectiveCycleTimeSec.toFixed(1)}s
                        </text>

                        {/* Station Code & Name Labels */}
                        <text
                          x={cx}
                          y={padT + plotH + 16}
                          textAnchor="middle"
                          fill={st.isBottleneck ? 'var(--crimson-bright)' : 'var(--cobalt)'}
                          fontSize="9.5"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {st.code}
                        </text>
                        <text
                          x={cx}
                          y={padT + plotH + 30}
                          textAnchor="middle"
                          fill="var(--ink-secondary)"
                          fontSize="9.5"
                          fontWeight="600"
                          fontFamily="Inter, sans-serif"
                        >
                          {lang === 'vi' ? st.nameVi : st.nameEn}
                        </text>
                        <text
                          x={cx}
                          y={padT + plotH + 43}
                          textAnchor="middle"
                          fill="var(--muted)"
                          fontSize="8.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {st.utilizationPct.toFixed(0)}% util
                        </text>
                      </g>
                    );
                  })}

                  {/* Customer Takt Time Horizontal Ceiling Reference Line */}
                  <line
                    x1={padL}
                    y1={yTakt}
                    x2={yW - padR}
                    y2={yTakt}
                    stroke="var(--emerald)"
                    strokeWidth="2.2"
                    strokeDasharray="6 4"
                  />
                  <rect
                    x={yW - padR - 102}
                    y={yTakt - 18}
                    width={100}
                    height={15}
                    rx="2"
                    fill="var(--emerald)"
                  />
                  <text
                    x={yW - padR - 52}
                    y={yTakt - 7.5}
                    textAnchor="middle"
                    fill="var(--on-emerald)"
                    fontSize="8.5"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    TAKT {result.taktTimeSec.toFixed(1)}s
                  </text>
                </svg>
              </div>

              {/* Yamazumi Chart Legend */}
              <div className="mt-3 flex flex-wrap items-center gap-4 font-mono-tech text-[10px] text-[var(--ink-secondary)]">
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[1px] bg-[var(--cobalt)]" />
                  {copy.legendEffective}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[1px] bg-[var(--crimson)]" />
                  {copy.legendBottleneck}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-[1px] border border-dashed border-[var(--border-strong)] bg-[var(--bg-inset)]" />
                  {copy.legendIdle}
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="h-0.5 w-4 bg-[var(--emerald)]" />
                  {copy.legendTakt}
                </span>
              </div>
            </div>
          </div>

          {/* Right 5 cols: Shift Demand Controls + TOC Expansion Advisor */}
          <div className="flex flex-col gap-4 lg:col-span-5">
            {/* Shift Demand & Takt Controls */}
            <div className="overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]">
              <div className="border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
                <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--cobalt)]">
                  {copy.demandControlTitle}
                </span>
              </div>
              <div className="space-y-4 p-4 font-mono-tech text-xs">
                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <label htmlFor="line-demand-slider" className="font-semibold text-[var(--ink-secondary)]">
                      {copy.targetDemand}
                    </label>
                    <span className="font-bold text-[var(--cobalt)]">
                      {input.targetShiftDemandUnits} u/shift
                    </span>
                  </div>
                  <input
                    id="line-demand-slider"
                    data-testid="line-demand-slider"
                    type="range"
                    min={400}
                    max={1400}
                    step={50}
                    value={input.targetShiftDemandUnits}
                    onChange={(e) =>
                      setInput((prev) => ({
                        ...prev,
                        targetShiftDemandUnits: Number(e.target.value),
                      }))
                    }
                    className="af-slider"
                  />
                </div>

                <div>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <label htmlFor="line-shift-hours-slider" className="font-semibold text-[var(--ink-secondary)]">
                      {copy.shiftHours}
                    </label>
                    <span className="font-bold text-[var(--emerald-bright)]">
                      {input.shiftHours} hrs ({(input.shiftHours * 3600).toLocaleString('en-US')}s)
                    </span>
                  </div>
                  <input
                    id="line-shift-hours-slider"
                    type="range"
                    min={6}
                    max={12}
                    step={1}
                    value={input.shiftHours}
                    onChange={(e) =>
                      setInput((prev) => ({
                        ...prev,
                        shiftHours: Number(e.target.value),
                      }))
                    }
                    className="af-slider af-slider-emerald"
                  />
                </div>
              </div>
            </div>

            {/* Theory-of-Constraints (TOC) Bottleneck Expansion Advisor */}
            <div className="flex-1 overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]">
              <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
                <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--ink)]">
                  {copy.advisorTitle}
                </span>
                <span className="rounded-[2px] border border-[var(--cobalt-border)] bg-[var(--cobalt-soft)] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-[var(--cobalt)]">
                  TOC NEXT MOVE
                </span>
              </div>

              <div className="p-4">
                <div
                  className={`flex items-start gap-2.5 rounded-[4px] border border-l-[3px] p-3 ${
                    result.taktCompliant
                      ? 'border-[var(--emerald)]/50 border-l-[var(--emerald)] bg-[var(--emerald-soft)]'
                      : 'border-[var(--crimson)]/60 border-l-[var(--crimson)] bg-[var(--crimson-soft)]'
                  }`}
                >
                  {result.taktCompliant ? (
                    <ShieldCheckIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--emerald-bright)]" />
                  ) : (
                    <AlertIcon className="mt-0.5 h-4 w-4 shrink-0 text-[var(--crimson-bright)]" />
                  )}
                  <div className="min-w-0 text-xs">
                    <p className="font-display font-bold text-[var(--ink)]">
                      {result.recommendation.stationCode} ·{' '}
                      {lang === 'vi'
                        ? result.recommendation.stationNameVi
                        : result.recommendation.stationNameEn}{' '}
                      ({result.recommendation.action === 'ADD_PARALLEL_ROBOT'
                        ? `${result.recommendation.currentRobots}x -> ${result.recommendation.recommendedRobots}x Robots`
                        : 'Kaizen -15% Cycle'})
                    </p>
                    <p className="mt-1 font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                      Bottleneck: {result.bottleneckCycleTimeSec.toFixed(1)}s -&gt;{' '}
                      <strong className="text-[var(--ink)]">
                        {result.recommendation.projectedBottleneckSec.toFixed(1)}s
                      </strong>{' '}
                      · LBE: {result.lineBalanceEfficiencyPct.toFixed(1)}% -&gt;{' '}
                      <strong className="text-[var(--emerald-bright)]">
                        {result.recommendation.projectedEfficiencyPct.toFixed(1)}%
                      </strong>
                    </p>
                    <p className="mt-1 font-mono-tech text-[11px] font-bold text-[var(--cobalt)]">
                      +{result.recommendation.projectedThroughputGainPct.toFixed(1)}% Throughput · +
                      {formatCompactVnd(result.recommendation.projectedShiftRevenueGainVnd, lang)} / shift
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* 5-Station Interactive Cycle-Time & Parallel Robot Configurator Cards */}
        <div className="mt-4 overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]">
          <div className="border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--ink)]">
              {copy.stationConfigTitle} (ST-01 -&gt; ST-05)
            </span>
          </div>

          <div className="grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-5">
            {result.stations.map((st) => (
              <div
                key={st.id}
                data-testid={`station-card-${st.id}`}
                className={`flex flex-col justify-between rounded-[4px] border border-l-[3px] p-3 font-mono-tech ${
                  st.exceedsTakt
                    ? 'border-[var(--crimson)] border-l-[var(--crimson)] bg-[var(--crimson-soft)]'
                    : st.isBottleneck
                      ? 'border-[var(--amber)] border-l-[var(--amber)] bg-[var(--amber-soft)]'
                      : 'border-[var(--border)] border-l-[var(--cobalt)] bg-[var(--bg-subtle)]'
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-1 text-[9px] font-bold">
                    <span className="text-[var(--muted)]">{st.code}</span>
                    {st.isBottleneck ? (
                      <span className="rounded-[2px] bg-[var(--crimson)] px-1.5 py-0.5 text-[8px] text-[var(--on-crimson)]">
                        {copy.bottleneckTag}
                      </span>
                    ) : st.exceedsTakt ? (
                      <span className="rounded-[2px] bg-[var(--amber)] px-1.5 py-0.5 text-[8px] text-[var(--on-amber)]">
                        {copy.overTaktTag}
                      </span>
                    ) : (
                      <span className="text-[var(--emerald-bright)]">{st.utilizationPct.toFixed(0)}%</span>
                    )}
                  </div>

                  <p className="font-display mt-1 text-xs font-bold text-[var(--ink)]">
                    {lang === 'vi' ? st.nameVi : st.nameEn}
                  </p>

                  {/* Raw Cycle Time Slider (12..65s) */}
                  <div className="mt-2.5">
                    <div className="mb-1 flex justify-between text-[10px]">
                      <span className="text-[var(--muted)]">{copy.cycleSlider}</span>
                      <span className="font-bold text-[var(--ink)]">{st.rawCycleTimeSec}s</span>
                    </div>
                    <input
                      aria-label={`${st.nameEn} cycle time seconds`}
                      data-testid={`station-cycle-${st.id}`}
                      type="range"
                      min={LINE_MIN_CYCLE_SEC}
                      max={LINE_MAX_CYCLE_SEC}
                      step={1}
                      value={st.rawCycleTimeSec}
                      onChange={(e) =>
                        handleUpdateStation(st.id, { cycleTimeSec: Number(e.target.value) })
                      }
                      className="af-slider"
                    />
                  </div>

                  {/* Parallel Robot Selector (1x, 2x, 3x) */}
                  <div className="mt-2.5">
                    <span className="mb-1 block text-[9px] font-semibold uppercase text-[var(--muted)]">
                      {copy.robotsLabel}
                    </span>
                    <div className="grid grid-cols-3 gap-1">
                      {[1, 2, 3].map((count) => {
                        const active = st.parallelRobots === count;
                        return (
                          <button
                            key={count}
                            type="button"
                            data-testid={`station-${st.id}-robots-${count}`}
                            aria-pressed={active}
                            onClick={() => handleUpdateStation(st.id, { parallelRobots: count })}
                            className={`rounded-[3px] border py-1 text-[10px] font-bold transition-colors cursor-pointer ${
                              active
                                ? 'border-[var(--cobalt)] bg-[var(--cobalt)] text-[var(--on-cobalt)]'
                                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--ink-secondary)] hover:border-[var(--cobalt)]'
                            }`}
                          >
                            {count}x
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                <div className="mt-3 flex items-center justify-between border-t border-[var(--border)] pt-2 text-[10px]">
                  <span className="text-[var(--muted)]">{copy.effectiveLabel}</span>
                  <span
                    data-testid={`station-eff-${st.id}`}
                    className={`font-bold ${
                      st.exceedsTakt ? 'text-[var(--crimson-bright)]' : 'text-[var(--cobalt)]'
                    }`}
                  >
                    {st.effectiveCycleTimeSec.toFixed(1)}s ({st.capacityUnitsPerHr.toFixed(0)} u/h)
                  </span>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

export default LineBalancingPanel;
