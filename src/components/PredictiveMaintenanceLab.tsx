import { useMemo, useState } from 'react';
import { FAULT_CATALOG } from '../data/factoryCatalog';
import { formatCompactVnd, formatUsd, formatVnd, I18N } from '../data/i18n';
import { FFT_HARMONICS_HZ } from '../engines/factoryTwin';
import {
  computePredictiveMaintenanceRoi,
  DEFAULT_MAINTENANCE_ROI_INPUT,
} from '../engines/gcodeSequencerEngine';
import type {
  ActiveFaults,
  FaultId,
  Iso10816Zone,
  Lang,
  MaintenanceRoiInput,
  OeeTelemetry,
  PredictiveWorkOrder,
  VibrationFftResult,
  WeibullRulResult,
} from '../types/factory';
import {
  AlertIcon,
  CalculatorIcon,
  ResetIcon,
  ShieldCheckIcon,
  WaveformIcon,
  WrenchIcon,
} from './Icons';

interface PredictiveMaintenanceLabProps {
  lang: Lang;
  activeFaults: ActiveFaults;
  onToggleFault: (faultId: FaultId) => void;
  onClearFaults: () => void;
  telemetry: OeeTelemetry;
  fft: VibrationFftResult;
  rul: WeibullRulResult;
  workOrders: PredictiveWorkOrder[];
}

function zoneStyles(zone: Iso10816Zone): { badge: string; stroke: string } {
  if (zone === 'A') {
    return {
      badge: 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)]',
      stroke: 'var(--emerald-bright)',
    };
  }
  if (zone === 'B') {
    return {
      badge: 'border-[var(--cobalt)] bg-[var(--cobalt-soft)] text-[var(--cobalt-bright)]',
      stroke: 'var(--cobalt)',
    };
  }
  if (zone === 'C') {
    return {
      badge: 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber-bright)]',
      stroke: 'var(--amber)',
    };
  }
  return {
    badge: 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]',
    stroke: 'var(--crimson)',
  };
}

export function PredictiveMaintenanceLab({
  lang,
  activeFaults,
  onToggleFault,
  onClearFaults,
  telemetry,
  fft,
  rul,
  workOrders,
}: PredictiveMaintenanceLabProps) {
  const t = I18N[lang];
  const anyFault = Object.values(activeFaults).some(Boolean);
  const isoStyle = zoneStyles(fft.isoZone);

  const [roiInput, setRoiInput] = useState<MaintenanceRoiInput>(DEFAULT_MAINTENANCE_ROI_INPUT);
  const roi = useMemo(
    () => computePredictiveMaintenanceRoi(roiInput, fft, rul, telemetry),
    [roiInput, fft, rul, telemetry],
  );

  // Build Bearing Vibration FFT SVG Spectrum coordinates (0..2500 Hz -> width 560, height 200)
  const fftW = 560;
  const fftH = 196;
  const padL = 38;
  const padR = 14;
  const padT = 18;
  const padB = 26;
  const plotW = fftW - padL - padR;
  const plotH = fftH - padT - padB;
  const maxAmp = Math.max(12, Math.ceil(fft.peakAmplitudeMmS * 1.15));

  const xForFreq = (hz: number) => padL + (hz / 2500) * plotW;
  const yForAmp = (amp: number) => padT + plotH - (Math.min(amp, maxAmp) / maxAmp) * plotH;

  const fftLinePoints = fft.bins
    .map((b) => `${xForFreq(b.freqHz).toFixed(1)},${yForAmp(b.amplitudeMmS).toFixed(1)}`)
    .join(' ');
  const fftAreaPoints = `${padL},${padT + plotH} ${fftLinePoints} ${padL + plotW},${padT + plotH}`;

  const harmonicMarkers: Array<{
    hz: number;
    label: string;
    amp: number;
    highlight: boolean;
  }> = [
    { hz: FFT_HARMONICS_HZ.shaft1x, label: '1X 30Hz', amp: fft.shaft1xAmplitudeMmS, highlight: activeFaults['grid-sag'] },
    { hz: FFT_HARMONICS_HZ.bpfo, label: 'BPFO 242Hz', amp: fft.bpfoAmplitudeMmS, highlight: activeFaults['spindle-overheat'] },
    { hz: FFT_HARMONICS_HZ.bpfi, label: 'BPFI 388Hz', amp: fft.bpfiAmplitudeMmS, highlight: activeFaults['bearing-crack'] },
    { hz: FFT_HARMONICS_HZ.gearMesh, label: 'GMF 960Hz', amp: fft.gearMeshAmplitudeMmS, highlight: activeFaults['conveyor-jam'] },
  ];

  // Build Weibull Survival Reliability Curve R(t) SVG coordinates
  const wbW = 360;
  const wbH = 152;
  const wbPadL = 34;
  const wbPadR = 12;
  const wbPadT = 14;
  const wbPadB = 24;
  const wbPlotW = wbW - wbPadL - wbPadR;
  const wbPlotH = wbH - wbPadT - wbPadB;
  const maxHours = Math.max(1200, rul.curve[rul.curve.length - 1]?.hours ?? 2000);

  const wbPoints = rul.curve
    .map((pt) => {
      const x = wbPadL + (pt.hours / maxHours) * wbPlotW;
      const y = wbPadT + wbPlotH - (pt.survivalPct / 100) * wbPlotH;
      return `${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(' ');
  const wbArea = `${wbPadL},${wbPadT + wbPlotH} ${wbPoints} ${wbPadL + wbPlotW},${wbPadT + wbPlotH}`;

  const rulX = wbPadL + (Math.min(rul.rulHours, maxHours) / maxHours) * wbPlotW;

  // OEE radial gauge math
  const gaugeRadius = 42;
  const gaugeCircumference = 2 * Math.PI * gaugeRadius;
  const gaugeOffset = gaugeCircumference * (1 - telemetry.oeePct / 100);
  const oeeStroke =
    telemetry.oeePct >= 82
      ? 'var(--emerald-bright)'
      : telemetry.oeePct >= 62
        ? 'var(--amber)'
        : 'var(--crimson)';

  return (
    <section
      id="predictive-lab"
      className="border-b border-[var(--border)] bg-[var(--bg)] px-4 py-8 sm:px-6"
    >
      <div className="mx-auto max-w-[1360px]">
        {/* Engineering Sheet Section Header */}
        <div className="mb-5 flex flex-col justify-between gap-3 border-b border-[var(--border)] pb-4 md:flex-row md:items-end">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-[2px] bg-[var(--cobalt)] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold tracking-wider text-[var(--on-cobalt)]">
                SEC-03
              </span>
              <span className="font-mono-tech text-[11px] font-bold uppercase tracking-widest text-[var(--cobalt)]">
                {t.sectionPredictiveEyebrow}
              </span>
            </div>
            <h2 className="font-display mt-1.5 text-xl font-bold tracking-tight text-[var(--ink)] md:text-2xl">
              {t.sectionPredictiveTitle}
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-[var(--ink-secondary)]">
              {t.sectionPredictiveDesc}
            </p>
          </div>

          <button
            type="button"
            data-testid="clear-all-faults-btn"
            onClick={onClearFaults}
            disabled={!anyFault}
            className={`inline-flex shrink-0 items-center gap-2 rounded-[4px] border px-3.5 py-2 font-mono-tech text-xs font-bold transition-colors ${
              anyFault
                ? 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)] hover:bg-[var(--emerald)] hover:text-[var(--on-emerald)] cursor-pointer'
                : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] opacity-60 cursor-not-allowed'
            }`}
          >
            <ResetIcon className="h-3.5 w-3.5" />
            {t.resetFaults}
          </button>
        </div>

        {/* 4 Live Industrial PLC Fault Injection Switches */}
        <div className="mb-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {FAULT_CATALOG.map((flt) => {
            const active = activeFaults[flt.id];
            return (
              <button
                key={flt.id}
                type="button"
                data-testid={`fault-btn-${flt.id}`}
                aria-pressed={active}
                onClick={() => onToggleFault(flt.id)}
                className={`group flex flex-col justify-between rounded-[4px] border border-l-[3px] p-3.5 text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--crimson)] border-l-[var(--crimson)] bg-[var(--crimson-soft)]'
                    : 'border-[var(--border)] border-l-[var(--border-strong)] bg-[var(--surface)] hover:border-[var(--border-strong)] hover:border-l-[var(--cobalt)] hover:bg-[var(--surface-elevated)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono-tech text-[10px] font-bold tracking-wider text-[var(--muted)]">
                    {flt.code}
                  </span>
                  <span
                    className={`inline-flex items-center gap-1 rounded-[2px] border px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase ${
                      active
                        ? 'border-[var(--crimson)] bg-[var(--crimson)] text-[var(--on-crimson)]'
                        : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)]'
                    }`}
                  >
                    <AlertIcon className="h-2.5 w-2.5" />
                    {active ? 'ACTIVE' : 'INJECT'}
                  </span>
                </div>

                <div className="mt-2">
                  <p
                    className={`font-display text-sm font-bold leading-snug ${
                      active ? 'text-[var(--crimson-bright)]' : 'text-[var(--ink)]'
                    }`}
                  >
                    {lang === 'vi' ? flt.labelVi : flt.labelEn}
                  </p>
                  <p className="mt-1 text-[11px] leading-relaxed text-[var(--ink-secondary)]">
                    {lang === 'vi' ? flt.impactVi : flt.impactEn}
                  </p>
                </div>
              </button>
            );
          })}
        </div>

        {/* OEE + Bearing FFT Spectrum + Weibull RUL Engineering Instrument Grid */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* OEE Telemetry Sheet (4 cols) */}
          <div className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] lg:col-span-4">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <div>
                <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                  {t.oeeOverall} (A × P × Q)
                </h3>
                <p className="font-mono-tech text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  DOC-OEE-22400 · ISO 22400 LIVE SHIFT
                </p>
              </div>
              <span
                data-testid="oee-status-badge"
                className={`rounded-[3px] border px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase ${
                  telemetry.statusLevel === 'nominal'
                    ? 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)]'
                    : telemetry.statusLevel === 'warning'
                      ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber-bright)]'
                      : 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]'
                }`}
              >
                {telemetry.statusLevel}
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between p-4">
              {/* Radial Gauge + A/P/Q Precision Bars */}
              <div className="my-2 flex items-center gap-4">
                <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
                  <svg viewBox="0 0 100 100" className="h-full w-full -rotate-90">
                    <circle
                      cx="50"
                      cy="50"
                      r={gaugeRadius}
                      fill="none"
                      stroke="var(--border)"
                      strokeWidth="8"
                    />
                    <circle
                      cx="50"
                      cy="50"
                      r={gaugeRadius}
                      fill="none"
                      stroke={oeeStroke}
                      strokeWidth="8"
                      strokeLinecap="butt"
                      strokeDasharray={gaugeCircumference}
                      strokeDashoffset={gaugeOffset}
                      className="transition-all duration-300"
                    />
                  </svg>
                  <div className="absolute inset-0 flex flex-col items-center justify-center font-mono-tech">
                    <span data-testid="oee-value-pct" className="text-lg font-bold text-[var(--ink)]">
                      {telemetry.oeePct.toFixed(1)}%
                    </span>
                    <span className="text-[9px] font-bold uppercase text-[var(--muted)]">OEE</span>
                  </div>
                </div>

                <div className="flex-1 space-y-2.5 font-mono-tech text-xs">
                  {[
                    { label: t.oeeAvailability, val: telemetry.availabilityPct, color: 'bg-[var(--cobalt)]' },
                    { label: t.oeePerformance, val: telemetry.performancePct, color: 'bg-[var(--amber)]' },
                    { label: t.oeeQuality, val: telemetry.qualityPct, color: 'bg-[var(--emerald)]' },
                  ].map((row) => (
                    <div key={row.label}>
                      <div className="mb-1 flex justify-between text-[11px]">
                        <span className="font-semibold text-[var(--ink-secondary)]">{row.label}</span>
                        <span className="font-bold text-[var(--ink)]">{row.val.toFixed(1)}%</span>
                      </div>
                      <div className="h-2 overflow-hidden rounded-[2px] border border-[var(--border)] bg-[var(--bg-inset)]">
                        <div
                          className={`h-full transition-all duration-300 ${row.color}`}
                          style={{ width: `${row.val}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Live Secondary Telemetry Matrix */}
              <div className="mt-3 grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-3 font-mono-tech text-xs">
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.cycleTime}</span>
                  <span className="font-bold text-[var(--ink)]">{telemetry.cycleTimeSec}s / part</span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.throughput}</span>
                  <span className="font-bold text-[var(--cobalt)]">
                    {telemetry.throughputUnitsPerHr} u/hr
                  </span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.gridVoltage}</span>
                  <span
                    className={`font-bold ${
                      activeFaults['grid-sag'] ? 'text-[var(--crimson-bright)]' : 'text-[var(--emerald-bright)]'
                    }`}
                  >
                    {telemetry.gridVoltageV}V · THD {telemetry.gridThdPct}%
                  </span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.motorLoad}</span>
                  <span className="font-bold text-[var(--amber-bright)]">{telemetry.motorLoadPct}%</span>
                </div>
              </div>
            </div>
          </div>

          {/* Bearing Vibration FFT Spectrum Analyzer (5 cols) */}
          <div className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] lg:col-span-5">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <div>
                <div className="flex items-center gap-1.5">
                  <WaveformIcon className="h-4 w-4 text-[var(--cobalt)]" />
                  <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                    {t.fftTitle}
                  </h3>
                </div>
                <p className="font-mono-tech mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                  SPEC-FFT-2500HZ · {t.fftSub}
                </p>
              </div>

              <span
                data-testid="fft-rms-badge"
                className={`rounded-[3px] border px-2 py-0.5 font-mono-tech text-[10px] font-bold ${isoStyle.badge}`}
              >
                {fft.rmsVelocityMmS.toFixed(2)} mm/s · {t.isoZoneLabel} {fft.isoZone}
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between p-4">
              {/* Interactive Engineering SVG FFT Spectrum */}
              <div className="mb-3 overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                <svg
                  viewBox={`0 0 ${fftW} ${fftH}`}
                  className="h-44 w-full"
                  role="img"
                  aria-label="Bearing Vibration FFT Spectrum 0 to 2500 Hz"
                >
                  <defs>
                    <linearGradient id="fftAreaGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={isoStyle.stroke} stopOpacity="0.28" />
                      <stop offset="100%" stopColor={isoStyle.stroke} stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {/* ISO 10816-3 Threshold Guide Lines */}
                  {[1.8, 4.5, 11.2].map((thresh) => {
                    if (thresh > maxAmp) return null;
                    const y = yForAmp(thresh);
                    return (
                      <g key={thresh}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={fftW - padR}
                          y2={y}
                          stroke="var(--border-strong)"
                          strokeDasharray="3 3"
                          strokeWidth="1"
                        />
                        <text
                          x={padL - 4}
                          y={y + 3}
                          textAnchor="end"
                          fill="var(--muted)"
                          fontSize="9"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {thresh}
                        </text>
                      </g>
                    );
                  })}

                  {/* Frequency axis ticks */}
                  {[0, 500, 1000, 1500, 2000, 2500].map((hz) => {
                    const x = xForFreq(hz);
                    return (
                      <g key={hz}>
                        <line
                          x1={x}
                          y1={padT}
                          x2={x}
                          y2={padT + plotH}
                          stroke="var(--border)"
                          strokeWidth="0.8"
                        />
                        <text
                          x={x}
                          y={fftH - 6}
                          textAnchor="middle"
                          fill="var(--muted)"
                          fontSize="9"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {hz}Hz
                        </text>
                      </g>
                    );
                  })}

                  {/* FFT Spectrum Area & Line */}
                  <polygon points={fftAreaPoints} fill="url(#fftAreaGrad)" />
                  <polyline
                    points={fftLinePoints}
                    fill="none"
                    stroke={isoStyle.stroke}
                    strokeWidth="2.1"
                    strokeLinejoin="round"
                  />

                  {/* Annotated Fault Harmonic Pins */}
                  {harmonicMarkers.map((hm) => {
                    const cx = xForFreq(hm.hz);
                    const cy = yForAmp(hm.amp);
                    const pinColor = hm.highlight ? 'var(--crimson)' : 'var(--cobalt)';
                    return (
                      <g key={hm.label}>
                        <line
                          x1={cx}
                          y1={cy}
                          x2={cx}
                          y2={padT + plotH}
                          stroke={pinColor}
                          strokeOpacity="0.55"
                          strokeDasharray="2 2"
                        />
                        <rect
                          x={cx - (hm.highlight ? 3.5 : 2.5)}
                          y={cy - (hm.highlight ? 3.5 : 2.5)}
                          width={hm.highlight ? 7 : 5}
                          height={hm.highlight ? 7 : 5}
                          fill={pinColor}
                        />
                        <text
                          x={Math.min(fftW - 44, Math.max(padL + 28, cx))}
                          y={Math.max(12, cy - 7)}
                          textAnchor="middle"
                          fill={pinColor}
                          fontSize="8.5"
                          fontWeight="700"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {hm.label}
                        </text>
                      </g>
                    );
                  })}
                </svg>
              </div>

              {/* Harmonic Peak Summary Matrix */}
              <div className="grid grid-cols-2 gap-1.5 font-mono-tech text-[10px] sm:grid-cols-4">
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5">
                  <span className="block text-[9px] font-semibold text-[var(--muted)]">1X (30Hz)</span>
                  <span className="font-bold text-[var(--ink)]">{fft.shaft1xAmplitudeMmS.toFixed(2)}</span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5">
                  <span className="block text-[9px] font-semibold text-[var(--muted)]">BPFO 242Hz</span>
                  <span className="font-bold text-[var(--ink)]">{fft.bpfoAmplitudeMmS.toFixed(2)}</span>
                </div>
                <div
                  className={`rounded-[4px] border px-2 py-1.5 ${
                    activeFaults['bearing-crack']
                      ? 'border-[var(--crimson)] bg-[var(--crimson-soft)]'
                      : 'border-[var(--border)] bg-[var(--bg-subtle)]'
                  }`}
                >
                  <span className="block text-[9px] font-semibold text-[var(--muted)]">BPFI 388Hz</span>
                  <span
                    data-testid="fft-bpfi-amp"
                    className={`font-bold ${
                      activeFaults['bearing-crack'] ? 'text-[var(--crimson-bright)]' : 'text-[var(--ink)]'
                    }`}
                  >
                    {fft.bpfiAmplitudeMmS.toFixed(2)}
                  </span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5">
                  <span className="block text-[9px] font-semibold text-[var(--muted)]">GMF 960Hz</span>
                  <span className="font-bold text-[var(--ink)]">{fft.gearMeshAmplitudeMmS.toFixed(2)}</span>
                </div>
              </div>
            </div>
          </div>

          {/* Weibull RUL Health Curve (3 cols) */}
          <div className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] lg:col-span-3">
            <div className="border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                {t.weibullTitle}
              </h3>
              <p className="font-mono-tech mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                MOD-RUL · {t.weibullSub}
              </p>
            </div>

            <div className="flex flex-1 flex-col justify-between p-4">
              <div className="mb-3 overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                <svg
                  viewBox={`0 0 ${wbW} ${wbH}`}
                  className="h-36 w-full"
                  role="img"
                  aria-label="Weibull Survival Probability Curve"
                >
                  <defs>
                    <linearGradient id="weibullGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor={isoStyle.stroke} stopOpacity="0.25" />
                      <stop offset="100%" stopColor={isoStyle.stroke} stopOpacity="0.02" />
                    </linearGradient>
                  </defs>

                  {[0, 50, 100].map((pct) => {
                    const y = wbPadT + wbPlotH - (pct / 100) * wbPlotH;
                    return (
                      <g key={pct}>
                        <line
                          x1={wbPadL}
                          y1={y}
                          x2={wbW - wbPadR}
                          y2={y}
                          stroke="var(--border)"
                          strokeDasharray="2 3"
                        />
                        <text
                          x={wbPadL - 5}
                          y={y + 3}
                          textAnchor="end"
                          fill="var(--muted)"
                          fontSize="9"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {pct}%
                        </text>
                      </g>
                    );
                  })}

                  <polygon points={wbArea} fill="url(#weibullGrad)" />
                  <polyline
                    points={wbPoints}
                    fill="none"
                    stroke={isoStyle.stroke}
                    strokeWidth="2.2"
                  />

                  {/* RUL Marker Line */}
                  <line
                    x1={rulX}
                    y1={wbPadT}
                    x2={rulX}
                    y2={wbPadT + wbPlotH}
                    stroke="var(--amber)"
                    strokeWidth="1.6"
                    strokeDasharray="3 2"
                  />
                  <text
                    x={Math.min(wbW - 38, Math.max(wbPadL + 28, rulX))}
                    y={wbH - 6}
                    textAnchor="middle"
                    fill="var(--amber-bright)"
                    fontSize="9"
                    fontWeight="700"
                    fontFamily="JetBrains Mono, monospace"
                  >
                    RUL {rul.rulHours}h
                  </text>
                </svg>
              </div>

              <div className="grid grid-cols-2 gap-2 font-mono-tech text-xs">
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.rulRemaining}</span>
                  <span
                    data-testid="weibull-rul-hours"
                    className={`text-sm font-bold ${
                      rul.rulHours < 500 ? 'text-[var(--crimson-bright)]' : 'text-[var(--emerald-bright)]'
                    }`}
                  >
                    {rul.rulHours.toLocaleString('en-US')} hrs
                  </span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.healthIndex}</span>
                  <span className="text-sm font-bold text-[var(--ink)]">{rul.healthIndexPct}%</span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.failRisk30d}</span>
                  <span
                    className={`font-bold ${
                      rul.failureProbability30dPct > 35 ? 'text-[var(--crimson-bright)]' : 'text-[var(--cobalt)]'
                    }`}
                  >
                    {rul.failureProbability30dPct.toFixed(1)}%
                  </span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.mtbfLabel}</span>
                  <span className="font-bold text-[var(--ink)]">{rul.mtbfHours}h</span>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Automated AI Predictive Maintenance Work Orders Dossier */}
        <div className="mt-4 overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
            <div className="flex items-center gap-2">
              <WrenchIcon className="h-4 w-4 text-[var(--amber)]" />
              <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                {t.workOrdersTitle}
              </h3>
              <span
                data-testid="work-orders-count"
                className="rounded-[3px] border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[var(--ink)]"
              >
                {workOrders.length}
              </span>
            </div>

            {workOrders.length > 0 && (
              <span className="rounded-[3px] border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] px-2 py-0.5 font-mono-tech text-xs font-bold text-[var(--emerald-bright)]">
                {t.downtimePrevented}:{' '}
                {formatCompactVnd(
                  workOrders.reduce((s, w) => s + w.downtimePreventedVnd, 0),
                  lang,
                )}
              </span>
            )}
          </div>

          <div className="p-4">
            {workOrders.length === 0 ? (
              <div className="flex items-center gap-3 rounded-[4px] border border-l-[3px] border-[var(--emerald)]/40 border-l-[var(--emerald)] bg-[var(--emerald-soft)] p-3.5">
                <ShieldCheckIcon className="h-5 w-5 shrink-0 text-[var(--emerald-bright)]" />
                <div>
                  <p className="font-display text-sm font-bold text-[var(--emerald-bright)]">
                    {t.workOrdersEmptyTitle}
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">
                    {t.workOrdersEmptyDesc}
                  </p>
                </div>
              </div>
            ) : (
              <div className="grid gap-3 md:grid-cols-2">
                {workOrders.map((wo) => (
                  <article
                    key={wo.id}
                    data-testid={`work-order-${wo.faultId}`}
                    className="rounded-[4px] border border-l-[3px] border-[var(--crimson)]/60 border-l-[var(--crimson)] bg-[var(--bg-subtle)] p-3.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2 font-mono-tech text-[10px]">
                        <span className="rounded-[2px] bg-[var(--crimson)] px-1.5 py-0.5 font-bold text-[var(--on-crimson)]">
                          {wo.priority}
                        </span>
                        <span className="font-bold text-[var(--ink)]">{wo.id}</span>
                        <span className="text-[var(--muted)]">{wo.assetCode}</span>
                      </div>
                      <span className="font-mono-tech text-[10px] font-bold text-[var(--emerald-bright)]">
                        {t.downtimePrevented}: {formatCompactVnd(wo.downtimePreventedVnd, lang)}
                      </span>
                    </div>

                    <h4 className="font-display mt-2 text-sm font-bold text-[var(--crimson-bright)]">
                      {lang === 'vi' ? wo.titleVi : wo.titleEn}
                    </h4>
                    <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                      {lang === 'vi' ? wo.diagnosisVi : wo.diagnosisEn}
                    </p>

                    {/* Spare Parts BOM Engineering Table */}
                    <div className="mt-2.5 overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--surface)]">
                      <div className="flex items-center justify-between border-b border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5 font-mono-tech text-[10px] font-bold uppercase text-[var(--muted)]">
                        <span>{t.bomParts}</span>
                        <span>
                          {t.repairEta}: {wo.estimatedRepairMin}m · BOM {formatVnd(wo.bomTotalVnd, lang)}
                        </span>
                      </div>
                      <ul className="divide-y divide-[var(--border)] font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                        {wo.spareParts.map((part) => (
                          <li key={part.sku} className="flex items-center justify-between gap-2 px-2.5 py-1.5">
                            <span className="truncate">
                              <strong className="text-[var(--cobalt)]">{part.sku}</strong> ·{' '}
                              {lang === 'vi' ? part.nameVi : part.nameEn} (×{part.qty})
                            </span>
                            <span className="shrink-0 font-bold text-[var(--ink)]">
                              {formatCompactVnd(part.qty * part.unitCostVnd, lang)}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <p className="mt-2.5 text-[11px] text-[var(--ink)]">
                      <strong className="font-mono-tech text-[10px] uppercase text-[var(--amber-bright)]">
                        {t.recommendedAction}:{' '}
                      </strong>
                      {lang === 'vi' ? wo.recommendedActionVi : wo.recommendedActionEn}
                    </p>
                  </article>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Predictive Maintenance Downtime ROI Simulator (Linked to Live ISO 10816 FFT & Weibull RUL) */}
        <div
          data-testid="maintenance-roi-simulator"
          className="mt-4 overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
            <div>
              <div className="flex items-center gap-2">
                <CalculatorIcon className="h-4 w-4 text-[var(--cobalt)]" />
                <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                  {t.roiTitle}
                </h3>
              </div>
              <p className="font-mono-tech mt-0.5 text-[9px] font-semibold uppercase tracking-wider text-[var(--muted)]">
                MOD-ROI-OPEX · {t.roiSub}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 font-mono-tech text-[10px]">
              <span
                data-testid="roi-live-urgency"
                className={`rounded-[3px] border px-2 py-0.5 font-bold uppercase ${
                  roi.liveUrgencyLevel === 'critical'
                    ? 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]'
                    : roi.liveUrgencyLevel === 'elevated'
                      ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber-bright)]'
                      : 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)]'
                }`}
              >
                {t.roiLiveFactor}: {roi.liveRiskMultiplier.toFixed(2)}x · Z-{fft.isoZone} · RUL ~{roi.projectedFailureWindowDays}d
              </span>
            </div>
          </div>

          <div className="grid gap-5 p-4 lg:grid-cols-12">
            {/* Interactive Factory Cost Parameter Sliders (5 cols) */}
            <div className="space-y-3 lg:col-span-5">
              <div>
                <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                  <label htmlFor="roi-downtime-rate" className="font-semibold text-[var(--ink-secondary)]">
                    {t.roiDowntimeRate}
                  </label>
                  <span className="font-bold text-[var(--cobalt)]">
                    {(roiInput.downtimeCostPerHrVnd / 1_000_000).toFixed(0)}M VND /{' '}
                    {formatUsd(roiInput.downtimeCostPerHrVnd / roiInput.usdExchangeRateVnd)}
                  </span>
                </div>
                <input
                  id="roi-downtime-rate"
                  data-testid="roi-downtime-slider"
                  type="range"
                  min={15}
                  max={120}
                  step={3}
                  value={Math.round(roiInput.downtimeCostPerHrVnd / 1_000_000)}
                  onChange={(e) =>
                    setRoiInput((prev) => ({
                      ...prev,
                      downtimeCostPerHrVnd: Number(e.target.value) * 1_000_000,
                    }))
                  }
                  className="af-slider"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                  <label htmlFor="roi-breakdown-hrs" className="font-semibold text-[var(--ink-secondary)]">
                    {t.roiBreakdownHrs}
                  </label>
                  <span className="font-bold text-[var(--ink)]">
                    {roiInput.avgUnplannedBreakdownHrs}h vs {roiInput.plannedSwapHrs}h PM
                  </span>
                </div>
                <input
                  id="roi-breakdown-hrs"
                  data-testid="roi-breakdown-slider"
                  type="range"
                  min={4}
                  max={36}
                  step={1}
                  value={roiInput.avgUnplannedBreakdownHrs}
                  onChange={(e) =>
                    setRoiInput((prev) => ({
                      ...prev,
                      avgUnplannedBreakdownHrs: Number(e.target.value),
                    }))
                  }
                  className="af-slider af-slider-amber"
                />
              </div>

              <div>
                <div className="mb-1 flex items-center justify-between font-mono-tech text-[11px]">
                  <label htmlFor="roi-events-yr" className="font-semibold text-[var(--ink-secondary)]">
                    {t.roiEventsYear}
                  </label>
                  <span className="font-bold text-[var(--ink)]">
                    {roiInput.plannedEventsPerYear} / yr
                  </span>
                </div>
                <input
                  id="roi-events-yr"
                  data-testid="roi-events-slider"
                  type="range"
                  min={1}
                  max={14}
                  step={1}
                  value={roiInput.plannedEventsPerYear}
                  onChange={(e) =>
                    setRoiInput((prev) => ({
                      ...prev,
                      plannedEventsPerYear: Number(e.target.value),
                    }))
                  }
                  className="af-slider af-slider-emerald"
                />
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1 font-mono-tech text-[11px]">
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                  <label htmlFor="roi-spare-kit" className="block text-[9px] font-semibold uppercase text-[var(--muted)]">
                    {t.roiSpareKit}
                  </label>
                  <input
                    id="roi-spare-kit"
                    type="number"
                    min={5}
                    max={80}
                    step={0.5}
                    value={Number((roiInput.spareBearingKitVnd / 1_000_000).toFixed(1))}
                    onChange={(e) =>
                      setRoiInput((prev) => ({
                        ...prev,
                        spareBearingKitVnd: Math.max(1, Number(e.target.value)) * 1_000_000,
                      }))
                    }
                    className="mt-1 w-full rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-bold text-[var(--emerald-bright)] outline-none focus:border-[var(--cobalt)]"
                  />
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                  <label htmlFor="roi-reactive-cost" className="block text-[9px] font-semibold uppercase text-[var(--muted)]">
                    {t.roiReactiveRepair}
                  </label>
                  <input
                    id="roi-reactive-cost"
                    type="number"
                    min={40}
                    max={500}
                    step={5}
                    value={Math.round(roiInput.reactiveBreakdownRepairVnd / 1_000_000)}
                    onChange={(e) =>
                      setRoiInput((prev) => ({
                        ...prev,
                        reactiveBreakdownRepairVnd: Math.max(20, Number(e.target.value)) * 1_000_000,
                      }))
                    }
                    className="mt-1 w-full rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-2 py-1 text-xs font-bold text-[var(--crimson-bright)] outline-none focus:border-[var(--cobalt)]"
                  />
                </div>
              </div>
            </div>

            {/* Live Financial OPEX & Avoided Downtime Dashboard (7 cols) */}
            <div className="flex flex-col justify-between gap-3 lg:col-span-7">
              <div className="grid gap-2.5 sm:grid-cols-3 font-mono-tech">
                <div className="rounded-[4px] border border-l-[3px] border-[var(--emerald)]/50 border-l-[var(--emerald)] bg-[var(--emerald-soft)] p-3">
                  <span className="block text-[9px] font-bold uppercase text-[var(--muted)]">
                    {t.roiAnnualSavings}
                  </span>
                  <span
                    data-testid="roi-annual-savings-vnd"
                    className="mt-1 block text-base font-bold text-[var(--emerald-bright)]"
                  >
                    {formatCompactVnd(roi.annualOpexSavingsVnd, lang)}
                  </span>
                  <span
                    data-testid="roi-annual-savings-usd"
                    className="text-xs font-bold text-[var(--ink)]"
                  >
                    {formatUsd(roi.annualOpexSavingsUsd)} / yr
                  </span>
                </div>

                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3">
                  <span className="block text-[9px] font-bold uppercase text-[var(--muted)]">
                    {t.roiAvoidedHrs}
                  </span>
                  <span
                    data-testid="roi-avoided-hours"
                    className="mt-1 block text-base font-bold text-[var(--cobalt)]"
                  >
                    {roi.avoidedDowntimeHoursPerYear.toFixed(1)} hrs
                  </span>
                  <span className="text-[10px] text-[var(--ink-secondary)]">
                    {formatCompactVnd(roi.avoidedDowntimeValueVnd, lang)} saved
                  </span>
                </div>

                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3">
                  <span className="block text-[9px] font-bold uppercase text-[var(--muted)]">
                    {t.roiPayback}
                  </span>
                  <span className="mt-1 block text-base font-bold text-[var(--amber-bright)]">
                    {roi.paybackMonths.toFixed(1)} mo
                  </span>
                  <span className="text-[10px] font-bold text-[var(--ink)]">
                    ROI {roi.roiPct.toLocaleString('en-US')}%
                  </span>
                </div>
              </div>

              {/* Planned Preventive Bearing vs Reactive Breakdown Cost Comparison Bars */}
              <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-3 font-mono-tech text-[11px]">
                <div className="mb-2 flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    {t.roiPlannedVsReactive}
                  </span>
                  <span className="text-[10px] font-bold text-[var(--emerald-bright)]">
                    -{Math.round((roi.annualOpexSavingsVnd / Math.max(1, roi.reactiveAnnualCostVnd)) * 100)}% OPEX
                  </span>
                </div>

                <div className="space-y-2.5">
                  <div>
                    <div className="mb-1 flex justify-between text-[10px]">
                      <span className="font-semibold text-[var(--crimson-bright)]">
                        Reactive Breakdown (Unplanned Stoppage + Rebuild)
                      </span>
                      <span className="font-bold text-[var(--ink)]">
                        {formatCompactVnd(roi.reactiveAnnualCostVnd, lang)} ({formatUsd(roi.reactiveAnnualCostVnd / roiInput.usdExchangeRateVnd)})
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-[2px] border border-[var(--border)] bg-[var(--bg-inset)]">
                      <div className="h-full w-full bg-[var(--crimson)]" />
                    </div>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-[10px]">
                      <span className="font-semibold text-[var(--emerald-bright)]">
                        Predictive SKF Bearing Swap (Planned Off-Shift)
                      </span>
                      <span className="font-bold text-[var(--ink)]">
                        {formatCompactVnd(roi.plannedAnnualCostVnd, lang)} ({formatUsd(roi.plannedAnnualCostVnd / roiInput.usdExchangeRateVnd)})
                      </span>
                    </div>
                    <div className="h-3 overflow-hidden rounded-[2px] border border-[var(--border)] bg-[var(--bg-inset)]">
                      <div
                        className="h-full bg-[var(--emerald)] transition-all duration-300"
                        style={{
                          width: `${Math.max(
                            3,
                            Math.min(
                              100,
                              Math.round(
                                (roi.plannedAnnualCostVnd / Math.max(1, roi.reactiveAnnualCostVnd)) * 100,
                              ),
                            ),
                          )}%`,
                        }}
                      />
                    </div>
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

export default PredictiveMaintenanceLab;
