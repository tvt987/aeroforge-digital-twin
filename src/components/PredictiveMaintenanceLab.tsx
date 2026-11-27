import { FAULT_CATALOG } from '../data/factoryCatalog';
import { formatCompactVnd, formatVnd, I18N } from '../data/i18n';
import { FFT_HARMONICS_HZ } from '../engines/factoryTwin';
import type {
  ActiveFaults,
  FaultId,
  Iso10816Zone,
  Lang,
  OeeTelemetry,
  PredictiveWorkOrder,
  VibrationFftResult,
  WeibullRulResult,
} from '../types/factory';
import {
  AlertIcon,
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
      badge: 'border-[var(--cyan)] bg-[var(--cyan-soft)] text-[var(--cyan-bright)]',
      stroke: 'var(--cyan-bright)',
    };
  }
  if (zone === 'C') {
    return {
      badge: 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber-bright)]',
      stroke: 'var(--amber-bright)',
    };
  }
  return {
    badge: 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]',
    stroke: 'var(--crimson-bright)',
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
        ? 'var(--amber-bright)'
        : 'var(--crimson-bright)';

  return (
    <section
      id="predictive-lab"
      className="mx-auto max-w-[1440px] px-4 py-10 sm:px-6"
    >
      {/* Section Header */}
      <div className="mb-6 flex flex-col justify-between gap-3 md:flex-row md:items-end">
        <div>
          <span className="font-mono-tech text-[11px] font-bold uppercase tracking-widest text-[var(--cyan-bright)]">
            {t.sectionPredictiveEyebrow}
          </span>
          <h2 className="font-display mt-1 text-2xl font-bold tracking-tight text-[var(--ink)] md:text-3xl">
            {t.sectionPredictiveTitle}
          </h2>
          <p className="mt-1.5 max-w-3xl text-sm text-[var(--ink-secondary)]">
            {t.sectionPredictiveDesc}
          </p>
        </div>

        <button
          type="button"
          data-testid="clear-all-faults-btn"
          onClick={onClearFaults}
          disabled={!anyFault}
          className={`inline-flex shrink-0 items-center gap-2 rounded-lg border px-3.5 py-2 font-mono-tech text-xs font-bold transition-colors ${
            anyFault
              ? 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)] hover:bg-[var(--emerald)] hover:text-[#04140d] cursor-pointer'
              : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] opacity-60 cursor-not-allowed'
          }`}
        >
          <ResetIcon className="h-3.5 w-3.5" />
          {t.resetFaults}
        </button>
      </div>

      {/* 4 Live Industrial Fault Injection Cards */}
      <div className="mb-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {FAULT_CATALOG.map((flt) => {
          const active = activeFaults[flt.id];
          return (
            <button
              key={flt.id}
              type="button"
              data-testid={`fault-btn-${flt.id}`}
              aria-pressed={active}
              onClick={() => onToggleFault(flt.id)}
              className={`group flex flex-col justify-between rounded-xl border p-3.5 text-left transition-all cursor-pointer ${
                active
                  ? 'border-[var(--crimson)] bg-[var(--crimson-soft)] shadow-sm'
                  : 'border-[var(--border)] bg-[var(--surface)] hover:border-[var(--border-strong)] hover:bg-[var(--surface-elevated)]'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono-tech text-[10px] font-bold tracking-wider text-[var(--muted)]">
                  {flt.code}
                </span>
                <span
                  className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase ${
                    active
                      ? 'bg-[var(--crimson)] text-white'
                      : 'bg-[var(--surface-elevated)] text-[var(--muted)]'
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

      {/* OEE + Bearing FFT Spectrum + Weibull RUL Grid */}
      <div className="grid gap-4 lg:grid-cols-12">
        {/* OEE Card (4 cols) */}
        <div className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:col-span-4">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                {t.oeeOverall} (A × P × Q)
              </h3>
              <p className="font-mono-tech text-[10px] text-[var(--muted)]">
                ISO 22400 LIVE SHIFT BENCHMARK
              </p>
            </div>
            <span
              data-testid="oee-status-badge"
              className={`rounded border px-2 py-0.5 font-mono-tech text-[10px] font-bold uppercase ${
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

          {/* Radial Gauge + A/P/Q Bars */}
          <div className="my-4 flex items-center gap-4">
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
                  strokeLinecap="round"
                  strokeDasharray={gaugeCircumference}
                  strokeDashoffset={gaugeOffset}
                  className="transition-all duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center font-mono-tech">
                <span data-testid="oee-value-pct" className="text-lg font-bold text-[var(--ink)]">
                  {telemetry.oeePct.toFixed(1)}%
                </span>
                <span className="text-[9px] uppercase text-[var(--muted)]">OEE</span>
              </div>
            </div>

            <div className="flex-1 space-y-2.5 font-mono-tech text-xs">
              {[
                { label: t.oeeAvailability, val: telemetry.availabilityPct, color: 'bg-[var(--cyan-bright)]' },
                { label: t.oeePerformance, val: telemetry.performancePct, color: 'bg-[var(--amber)]' },
                { label: t.oeeQuality, val: telemetry.qualityPct, color: 'bg-[var(--emerald-bright)]' },
              ].map((row) => (
                <div key={row.label}>
                  <div className="mb-1 flex justify-between text-[11px]">
                    <span className="text-[var(--ink-secondary)]">{row.label}</span>
                    <span className="font-bold text-[var(--ink)]">{row.val.toFixed(1)}%</span>
                  </div>
                  <div className="h-1.5 overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                    <div
                      className={`h-full rounded-full transition-all duration-300 ${row.color}`}
                      style={{ width: `${row.val}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Live Secondary Telemetry Mini-Tiles */}
          <div className="grid grid-cols-2 gap-2 border-t border-[var(--border)] pt-3 font-mono-tech text-xs">
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
              <span className="block text-[10px] text-[var(--muted)]">{t.cycleTime}</span>
              <span className="font-bold text-[var(--ink)]">{telemetry.cycleTimeSec}s / part</span>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
              <span className="block text-[10px] text-[var(--muted)]">{t.throughput}</span>
              <span className="font-bold text-[var(--cyan-bright)]">
                {telemetry.throughputUnitsPerHr} u/hr
              </span>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
              <span className="block text-[10px] text-[var(--muted)]">{t.gridVoltage}</span>
              <span
                className={`font-bold ${
                  activeFaults['grid-sag'] ? 'text-[var(--crimson-bright)]' : 'text-[var(--emerald-bright)]'
                }`}
              >
                {telemetry.gridVoltageV}V · THD {telemetry.gridThdPct}%
              </span>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
              <span className="block text-[10px] text-[var(--muted)]">{t.motorLoad}</span>
              <span className="font-bold text-[var(--amber-bright)]">{telemetry.motorLoadPct}%</span>
            </div>
          </div>
        </div>

        {/* Bearing Vibration FFT Spectrum Analyzer (5 cols) */}
        <div className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:col-span-5">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-1.5">
                <WaveformIcon className="h-4 w-4 text-[var(--cyan-bright)]" />
                <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                  {t.fftTitle}
                </h3>
              </div>
              <p className="font-mono-tech mt-0.5 text-[10px] text-[var(--muted)]">
                {t.fftSub}
              </p>
            </div>

            <div className="flex items-center gap-2 font-mono-tech">
              <span
                data-testid="fft-rms-badge"
                className={`rounded border px-2 py-0.5 text-[10px] font-bold ${isoStyle.badge}`}
              >
                {fft.rmsVelocityMmS.toFixed(2)} mm/s · {t.isoZoneLabel} {fft.isoZone}
              </span>
            </div>
          </div>

          {/* Interactive SVG FFT Spectrum */}
          <div className="my-3 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
            <svg
              viewBox={`0 0 ${fftW} ${fftH}`}
              className="h-44 w-full"
              role="img"
              aria-label="Bearing Vibration FFT Spectrum 0 to 2500 Hz"
            >
              <defs>
                <linearGradient id="fftAreaGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={isoStyle.stroke} stopOpacity="0.45" />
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
                      strokeWidth="0.7"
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
                strokeWidth="2"
                strokeLinejoin="round"
              />

              {/* Annotated Fault Harmonic Pins */}
              {harmonicMarkers.map((hm) => {
                const cx = xForFreq(hm.hz);
                const cy = yForAmp(hm.amp);
                const pinColor = hm.highlight ? 'var(--crimson-bright)' : 'var(--cyan-bright)';
                return (
                  <g key={hm.label}>
                    <line
                      x1={cx}
                      y1={cy}
                      x2={cx}
                      y2={padT + plotH}
                      stroke={pinColor}
                      strokeOpacity="0.5"
                      strokeDasharray="2 2"
                    />
                    <circle cx={cx} cy={cy} r={hm.highlight ? 4.2 : 3} fill={pinColor} />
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

          {/* Harmonic Peak Summary Strip */}
          <div className="grid grid-cols-4 gap-1.5 font-mono-tech text-[10px]">
            <div className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5">
              <span className="block text-[9px] text-[var(--muted)]">1X (30Hz)</span>
              <span className="font-bold text-[var(--ink)]">{fft.shaft1xAmplitudeMmS.toFixed(2)}</span>
            </div>
            <div className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5">
              <span className="block text-[9px] text-[var(--muted)]">BPFO 242Hz</span>
              <span className="font-bold text-[var(--ink)]">{fft.bpfoAmplitudeMmS.toFixed(2)}</span>
            </div>
            <div
              className={`rounded border px-2 py-1.5 ${
                activeFaults['bearing-crack']
                  ? 'border-[var(--crimson)] bg-[var(--crimson-soft)]'
                  : 'border-[var(--border)] bg-[var(--bg-subtle)]'
              }`}
            >
              <span className="block text-[9px] text-[var(--muted)]">BPFI 388Hz</span>
              <span
                data-testid="fft-bpfi-amp"
                className={`font-bold ${
                  activeFaults['bearing-crack'] ? 'text-[var(--crimson-bright)]' : 'text-[var(--ink)]'
                }`}
              >
                {fft.bpfiAmplitudeMmS.toFixed(2)}
              </span>
            </div>
            <div className="rounded border border-[var(--border)] bg-[var(--bg-subtle)] px-2 py-1.5">
              <span className="block text-[9px] text-[var(--muted)]">GMF 960Hz</span>
              <span className="font-bold text-[var(--ink)]">{fft.gearMeshAmplitudeMmS.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Weibull RUL Health Curve (3 cols) */}
        <div className="flex flex-col justify-between rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4 lg:col-span-3">
          <div>
            <h3 className="font-display text-sm font-bold text-[var(--ink)]">
              {t.weibullTitle}
            </h3>
            <p className="font-mono-tech mt-0.5 text-[10px] text-[var(--muted)]">
              {t.weibullSub}
            </p>
          </div>

          <div className="my-3 overflow-hidden rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
            <svg
              viewBox={`0 0 ${wbW} ${wbH}`}
              className="h-36 w-full"
              role="img"
              aria-label="Weibull Survival Probability Curve"
            >
              <defs>
                <linearGradient id="weibullGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={isoStyle.stroke} stopOpacity="0.4" />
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
                stroke="var(--amber-bright)"
                strokeWidth="1.5"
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
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
              <span className="block text-[9px] text-[var(--muted)]">{t.rulRemaining}</span>
              <span
                data-testid="weibull-rul-hours"
                className={`text-sm font-bold ${
                  rul.rulHours < 500 ? 'text-[var(--crimson-bright)]' : 'text-[var(--emerald-bright)]'
                }`}
              >
                {rul.rulHours.toLocaleString('en-US')} hrs
              </span>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
              <span className="block text-[9px] text-[var(--muted)]">{t.healthIndex}</span>
              <span className="text-sm font-bold text-[var(--ink)]">{rul.healthIndexPct}%</span>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
              <span className="block text-[9px] text-[var(--muted)]">{t.failRisk30d}</span>
              <span
                className={`font-bold ${
                  rul.failureProbability30dPct > 35 ? 'text-[var(--crimson-bright)]' : 'text-[var(--cyan-bright)]'
                }`}
              >
                {rul.failureProbability30dPct.toFixed(1)}%
              </span>
            </div>
            <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
              <span className="block text-[9px] text-[var(--muted)]">{t.mtbfLabel}</span>
              <span className="font-bold text-[var(--ink)]">{rul.mtbfHours}h</span>
            </div>
          </div>
        </div>
      </div>

      {/* Automated AI Predictive Maintenance Work Orders Feed */}
      <div className="mt-5 rounded-xl border border-[var(--border)] bg-[var(--surface)] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <WrenchIcon className="h-4 w-4 text-[var(--amber)]" />
            <h3 className="font-display text-sm font-bold text-[var(--ink)]">
              {t.workOrdersTitle}
            </h3>
            <span
              data-testid="work-orders-count"
              className="rounded-full border border-[var(--border-strong)] bg-[var(--surface-elevated)] px-2 py-0.5 font-mono-tech text-[10px] font-bold text-[var(--ink)]"
            >
              {workOrders.length}
            </span>
          </div>

          {workOrders.length > 0 && (
            <span className="font-mono-tech text-xs font-bold text-[var(--emerald-bright)]">
              {t.downtimePrevented}:{' '}
              {formatCompactVnd(
                workOrders.reduce((s, w) => s + w.downtimePreventedVnd, 0),
                lang,
              )}
            </span>
          )}
        </div>

        {workOrders.length === 0 ? (
          <div className="flex items-center gap-3 rounded-lg border border-[var(--emerald)]/40 bg-[var(--emerald-soft)] p-3.5">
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
                className="rounded-lg border border-[var(--crimson)]/60 bg-[var(--bg-subtle)] p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-mono-tech text-[10px]">
                    <span className="rounded bg-[var(--crimson)] px-1.5 py-0.5 font-bold text-white">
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

                {/* Spare Parts BOM Table */}
                <div className="mt-2.5 rounded border border-[var(--border)] bg-[var(--surface)] p-2">
                  <div className="mb-1 flex items-center justify-between font-mono-tech text-[10px] font-semibold uppercase text-[var(--muted)]">
                    <span>{t.bomParts}</span>
                    <span>
                      {t.repairEta}: {wo.estimatedRepairMin}m · BOM {formatVnd(wo.bomTotalVnd, lang)}
                    </span>
                  </div>
                  <ul className="space-y-1 font-mono-tech text-[11px] text-[var(--ink-secondary)]">
                    {wo.spareParts.map((part) => (
                      <li key={part.sku} className="flex items-center justify-between gap-2">
                        <span className="truncate">
                          <strong className="text-[var(--cyan-bright)]">{part.sku}</strong> ·{' '}
                          {lang === 'vi' ? part.nameVi : part.nameEn} (×{part.qty})
                        </span>
                        <span className="shrink-0 font-semibold text-[var(--ink)]">
                          {formatCompactVnd(part.qty * part.unitCostVnd, lang)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>

                <p className="mt-2 text-[11px] text-[var(--ink)]">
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
    </section>
  );
}
