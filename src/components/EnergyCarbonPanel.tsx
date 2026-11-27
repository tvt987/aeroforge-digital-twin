import { formatCompactVnd, formatVnd, I18N } from '../data/i18n';
import type {
  EnergyOptimizerInput,
  EnergyOptimizerResult,
  Lang,
} from '../types/factory';
import { SolarBoltIcon } from './Icons';

interface EnergyCarbonPanelProps {
  lang: Lang;
  input: EnergyOptimizerInput;
  result: EnergyOptimizerResult;
  onChange: (patch: Partial<EnergyOptimizerInput>) => void;
}

export function EnergyCarbonPanel({
  lang,
  input,
  result,
  onChange,
}: EnergyCarbonPanelProps) {
  const t = I18N[lang];

  // 24-Hour Load vs Solar PV & EVN 3-Tier Tariff SVG Chart
  const chartW = 720;
  const chartH = 236;
  const padL = 44;
  const padR = 16;
  const padT = 20;
  const padB = 28;
  const plotW = chartW - padL - padR;
  const plotH = chartH - padT - padB;

  const maxKw = Math.max(
    750,
    ...result.hourly.map((h) => Math.max(h.factoryLoadKw, h.solarGenKw, h.netGridKw)),
  );
  const scaleMaxKw = Math.ceil(maxKw / 100) * 100;

  const xForHour = (hour: number) => padL + (hour / 23) * plotW;
  const yForKw = (kw: number) => padT + plotH - (kw / scaleMaxKw) * plotH;

  const loadLine = result.hourly
    .map((h) => `${xForHour(h.hour).toFixed(1)},${yForKw(h.factoryLoadKw).toFixed(1)}`)
    .join(' ');
  const netGridLine = result.hourly
    .map((h) => `${xForHour(h.hour).toFixed(1)},${yForKw(h.netGridKw).toFixed(1)}`)
    .join(' ');
  const solarLine = result.hourly
    .map((h) => `${xForHour(h.hour).toFixed(1)},${yForKw(h.solarGenKw).toFixed(1)}`)
    .join(' ');
  const solarArea = `${xForHour(0)},${padT + plotH} ${solarLine} ${xForHour(23)},${padT + plotH}`;

  return (
    <section
      id="evn-energy"
      className="cad-grid px-4 py-8 sm:px-6"
    >
      <div className="mx-auto max-w-[1360px]">
        {/* Section Header */}
        <div className="mb-5 border-b border-[var(--border)] pb-4">
          <div className="flex items-center gap-2">
            <span className="rounded-[2px] bg-[var(--emerald)] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold tracking-wider text-[var(--on-emerald)]">
              SEC-04
            </span>
            <span className="font-mono-tech text-[11px] font-bold uppercase tracking-widest text-[var(--emerald-bright)]">
              {t.sectionEnergyEyebrow}
            </span>
          </div>
          <h2 className="font-display mt-1.5 text-xl font-bold tracking-tight text-[var(--ink)] md:text-2xl">
            {t.sectionEnergyTitle}
          </h2>
          <p className="mt-1 max-w-3xl text-sm text-[var(--ink-secondary)]">
            {t.sectionEnergyDesc}
          </p>
        </div>

        <div className="grid gap-4 lg:grid-cols-12">
          {/* Controls & Financial KPIs (4 cols) */}
          <div className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] lg:col-span-4">
            <div className="border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--cobalt)]">
                MOD-03A // SOLAR PV & BESS PARAMETERS
              </span>
            </div>

            <div className="flex flex-1 flex-col justify-between gap-4 p-4">
              <div className="space-y-4">
                {/* Rooftop Solar PV Slider */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between font-mono-tech text-xs">
                    <label htmlFor="solar-kwp-slider" className="font-semibold text-[var(--ink-secondary)]">
                      {t.solarCapacity}
                    </label>
                    <span
                      data-testid="solar-kwp-val"
                      className="rounded-[2px] border border-[var(--border)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-bold text-[var(--amber-bright)]"
                    >
                      {input.solarKwp} kWp
                    </span>
                  </div>
                  <input
                    id="solar-kwp-slider"
                    data-testid="solar-kwp-slider"
                    type="range"
                    min={100}
                    max={1000}
                    step={25}
                    value={input.solarKwp}
                    onChange={(e) => onChange({ solarKwp: Number(e.target.value) })}
                    className="af-slider af-slider-amber"
                  />
                  <div className="mt-1 flex justify-between font-mono-tech text-[10px] text-[var(--muted)]">
                    <span>100 kWp</span>
                    <span>550 kWp</span>
                    <span>1,000 kWp</span>
                  </div>
                </div>

                {/* LFP BESS Storage Slider */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between font-mono-tech text-xs">
                    <label htmlFor="bess-kwh-slider" className="font-semibold text-[var(--ink-secondary)]">
                      {t.bessCapacity}
                    </label>
                    <span
                      data-testid="bess-kwh-val"
                      className="rounded-[2px] border border-[var(--border)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-bold text-[var(--cobalt)]"
                    >
                      {input.bessKwh} kWh
                    </span>
                  </div>
                  <input
                    id="bess-kwh-slider"
                    data-testid="bess-kwh-slider"
                    type="range"
                    min={0}
                    max={1200}
                    step={50}
                    value={input.bessKwh}
                    onChange={(e) => onChange({ bessKwh: Number(e.target.value) })}
                    className="af-slider"
                  />
                  <div className="mt-1 flex justify-between font-mono-tech text-[10px] text-[var(--muted)]">
                    <span>0 kWh</span>
                    <span>600 kWh</span>
                    <span>1,200 kWh</span>
                  </div>
                </div>

                {/* Shift Utilization Slider */}
                <div>
                  <div className="mb-1.5 flex items-center justify-between font-mono-tech text-xs">
                    <label htmlFor="shift-util-slider" className="font-semibold text-[var(--ink-secondary)]">
                      {t.shiftUtil}
                    </label>
                    <span className="rounded-[2px] border border-[var(--border)] bg-[var(--bg-subtle)] px-1.5 py-0.5 font-bold text-[var(--emerald-bright)]">
                      {input.shiftUtilizationPct}%
                    </span>
                  </div>
                  <input
                    id="shift-util-slider"
                    data-testid="shift-util-slider"
                    type="range"
                    min={60}
                    max={100}
                    step={5}
                    value={input.shiftUtilizationPct}
                    onChange={(e) => onChange({ shiftUtilizationPct: Number(e.target.value) })}
                    className="af-slider af-slider-emerald"
                  />
                </div>
              </div>

              {/* Highlighted Monthly Savings Card */}
              <div className="rounded-[4px] border border-l-[3px] border-[var(--emerald)]/45 border-l-[var(--emerald)] bg-[var(--emerald-soft)] p-3.5">
                <div className="flex items-center justify-between">
                  <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--emerald-bright)]">
                    {t.monthlySavings}
                  </span>
                  <span className="rounded-[2px] bg-[var(--emerald)] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold text-[var(--on-emerald)]">
                    -{result.savingsPct.toFixed(1)}%
                  </span>
                </div>
                <p
                  data-testid="evn-monthly-savings"
                  className="font-mono-tech mt-1 text-2xl font-bold text-[var(--ink)]"
                >
                  {formatVnd(result.monthlySavingsVnd, lang)}
                </p>
                <p className="font-mono-tech mt-1 text-[11px] font-medium text-[var(--ink-secondary)]">
                  {t.annualSavings}: {formatCompactVnd(result.annualSavingsVnd, lang)}
                </p>
              </div>

              {/* Decarbonization & Payback Matrix */}
              <div className="grid grid-cols-2 gap-2 font-mono-tech text-xs">
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2.5">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.co2Avoided}</span>
                  <span data-testid="evn-co2-tons" className="text-sm font-bold text-[var(--emerald-bright)]">
                    {result.annualCo2AvoidedTons.toFixed(1)} tCO₂e
                  </span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2.5">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.paybackPeriod}</span>
                  <span className="text-sm font-bold text-[var(--cobalt)]">
                    {result.paybackYears.toFixed(1)} {lang === 'vi' ? 'năm' : 'yrs'}
                  </span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2.5">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.peakShaving}</span>
                  <span className="font-bold text-[var(--amber-bright)]">
                    {result.peakShavingPct.toFixed(1)}%
                  </span>
                </div>
                <div className="rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2.5">
                  <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">{t.capexEst}</span>
                  <span className="font-bold text-[var(--ink)]">
                    {formatCompactVnd(result.capexVnd, lang)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* 24-Hour EVN 3-Tier Tariff + Solar PV + Net Grid SVG Chart (8 cols) */}
          <div className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <SolarBoltIcon className="h-4 w-4 text-[var(--amber)]" />
                <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                  {t.evnChartTitle}
                </h3>
              </div>

              {/* Tariff & Series Legend */}
              <div className="flex flex-wrap items-center gap-3 font-mono-tech text-[10px]">
                <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                  <span className="h-2.5 w-2.5 rounded-[1px] border border-[var(--crimson)] bg-[var(--crimson)]/25" />
                  {t.tierPeak}
                </span>
                <span className="inline-flex items-center gap-1 text-[var(--ink-secondary)]">
                  <span className="h-2.5 w-2.5 rounded-[1px] border border-[var(--emerald)] bg-[var(--emerald)]/20" />
                  {t.tierOffPeak}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--ink)]">
                  <span className="h-0.5 w-3.5 bg-[var(--ink)]" />
                  {t.legendLoad}
                </span>
                <span className="inline-flex items-center gap-1 font-semibold text-[var(--amber-bright)]">
                  <span className="h-2.5 w-2.5 rounded-[1px] border border-[var(--amber)] bg-[var(--amber)]/40" />
                  {t.legendSolar}
                </span>
                <span className="inline-flex items-center gap-1 font-bold text-[var(--cobalt)]">
                  <span className="h-0.5 w-3.5 bg-[var(--cobalt)]" />
                  {t.legendNetGrid}
                </span>
              </div>
            </div>

            <div className="flex flex-1 flex-col justify-between p-4">
              <div className="mb-3 overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2">
                <svg
                  viewBox={`0 0 ${chartW} ${chartH}`}
                  className="h-60 w-full"
                  role="img"
                  aria-label="24-hour EVN tariff load and solar microgrid chart"
                >
                  <defs>
                    <linearGradient id="solarFillGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="var(--amber)" stopOpacity="0.34" />
                      <stop offset="100%" stopColor="var(--amber)" stopOpacity="0.03" />
                    </linearGradient>
                  </defs>

                  {/* EVN 3-Tier Hourly Background Tariff Bands */}
                  {result.hourly.map((pt) => {
                    const bandW = plotW / 23;
                    const x = Math.max(padL, xForHour(pt.hour) - bandW * 0.5);
                    const fill =
                      pt.tariffTier === 'peak'
                        ? 'var(--peak-band)'
                        : pt.tariffTier === 'off-peak'
                          ? 'var(--offpeak-band)'
                          : 'transparent';
                    if (fill === 'transparent') return null;
                    return (
                      <rect
                        key={pt.hour}
                        x={x}
                        y={padT}
                        width={Math.min(bandW, padL + plotW - x)}
                        height={plotH}
                        fill={fill}
                      />
                    );
                  })}

                  {/* Horizontal kW Grid Lines */}
                  {[0, 0.25, 0.5, 0.75, 1].map((frac) => {
                    const kw = Math.round(scaleMaxKw * frac);
                    const y = yForKw(kw);
                    return (
                      <g key={kw}>
                        <line
                          x1={padL}
                          y1={y}
                          x2={chartW - padR}
                          y2={y}
                          stroke="var(--border)"
                          strokeDasharray="3 3"
                        />
                        <text
                          x={padL - 6}
                          y={y + 3}
                          textAnchor="end"
                          fill="var(--muted)"
                          fontSize="9.5"
                          fontFamily="JetBrains Mono, monospace"
                        >
                          {kw}
                        </text>
                      </g>
                    );
                  })}

                  {/* Hour X-Axis Labels */}
                  {[0, 3, 6, 9, 12, 15, 18, 21, 23].map((h) => (
                    <g key={h}>
                      <line
                        x1={xForHour(h)}
                        y1={padT}
                        x2={xForHour(h)}
                        y2={padT + plotH}
                        stroke="var(--border)"
                        strokeWidth="0.6"
                      />
                      <text
                        x={xForHour(h)}
                        y={chartH - 7}
                        textAnchor="middle"
                        fill="var(--muted)"
                        fontSize="9.5"
                        fontFamily="JetBrains Mono, monospace"
                      >
                        {String(h).padStart(2, '0')}:00
                      </text>
                    </g>
                  ))}

                  {/* Solar PV Generation Area + Stroke */}
                  <polygon points={solarArea} fill="url(#solarFillGrad)" />
                  <polyline
                    points={solarLine}
                    fill="none"
                    stroke="var(--amber)"
                    strokeWidth="2.1"
                  />

                  {/* Baseline Factory Load Dashed Line */}
                  <polyline
                    points={loadLine}
                    fill="none"
                    stroke="var(--ink)"
                    strokeOpacity="0.68"
                    strokeDasharray="5 3"
                    strokeWidth="1.8"
                  />

                  {/* Net Optimized EVN Grid Draw Solid Blueprint Cobalt Curve */}
                  <polyline
                    points={netGridLine}
                    fill="none"
                    stroke="var(--cobalt)"
                    strokeWidth="2.6"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>

              {/* 3-Tier Tariff Summary Schedule */}
              <div className="grid grid-cols-1 gap-2 font-mono-tech text-xs sm:grid-cols-3">
                <div className="rounded-[4px] border border-l-[3px] border-[var(--border)] border-l-[var(--emerald)] bg-[var(--bg-subtle)] px-3 py-2">
                  <span className="block text-[10px] font-bold text-[var(--emerald-bright)]">{t.tierOffPeak}</span>
                  <span className="text-[11px] text-[var(--ink-secondary)]">
                    22:00 – 04:00 · BESS Charge Window
                  </span>
                </div>
                <div className="rounded-[4px] border border-l-[3px] border-[var(--border)] border-l-[var(--cobalt)] bg-[var(--bg-subtle)] px-3 py-2">
                  <span className="block text-[10px] font-bold text-[var(--ink)]">{t.tierNormal}</span>
                  <span className="text-[11px] text-[var(--ink-secondary)]">
                    04:00–09:30 · 11:30–17:00 · 20:00–22:00
                  </span>
                </div>
                <div className="rounded-[4px] border border-l-[3px] border-[var(--border)] border-l-[var(--crimson)] bg-[var(--bg-subtle)] px-3 py-2">
                  <span className="block text-[10px] font-bold text-[var(--crimson-bright)]">{t.tierPeak}</span>
                  <span className="text-[11px] text-[var(--ink-secondary)]">
                    09:30–11:30 · 17:00–20:00 · BESS Discharge
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default EnergyCarbonPanel;
