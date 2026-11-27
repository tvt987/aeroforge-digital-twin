import { I18N } from '../data/i18n';
import {
  DEFAULT_GCODE_WAYPOINTS,
  reorderWaypoints,
  TABLE_SAFETY_GUARD_Z_MM,
  UNSAFE_COLLISION_WAYPOINT,
} from '../engines/gcodeSequencerEngine';
import type {
  GCodeCommand,
  GCodePlaybackSample,
  GCodeProgramValidationResult,
  GCodeWaypoint,
  Lang,
} from '../types/factory';
import { triggerTextDownload } from '../utils/exportDossier';
import {
  AlertIcon,
  ArrowDownIcon,
  ArrowUpIcon,
  CodeTerminalIcon,
  DownloadIcon,
  PauseIcon,
  PlayIcon,
  PlusIcon,
  ResetIcon,
  ShieldCheckIcon,
  StopIcon,
  TrashIcon,
} from './Icons';

interface GCodeSequencerPanelProps {
  lang: Lang;
  waypoints: GCodeWaypoint[];
  onChangeWaypoints: (next: GCodeWaypoint[]) => void;
  validation: GCodeProgramValidationResult;
  isPlaying: boolean;
  isActiveMode: boolean;
  playbackSample: GCodePlaybackSample;
  onPlay: () => void;
  onPause: () => void;
  onStop: () => void;
  onJumpToStep: (index: number) => void;
}

const GCODE_COMMANDS: Array<{ code: GCodeCommand; tagEn: string; tagVi: string }> = [
  { code: 'G00', tagEn: 'Rapid', tagVi: 'Nhanh' },
  { code: 'G01', tagEn: 'Linear Weld', tagVi: 'Hàn Tuyến Tính' },
  { code: 'G04', tagEn: 'Dwell Inspect', tagVi: 'Dừng Kiểm Tra' },
  { code: 'M03', tagEn: 'Laser On', tagVi: 'Bật Laser' },
  { code: 'M05', tagEn: 'Laser Off', tagVi: 'Tắt Laser' },
];

function commandBadgeClass(cmd: GCodeCommand): string {
  if (cmd === 'M03') return 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]';
  if (cmd === 'G01') return 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber-bright)]';
  if (cmd === 'G04') return 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)]';
  if (cmd === 'M05') return 'border-[var(--border-strong)] bg-[var(--bg-inset)] text-[var(--ink-secondary)]';
  return 'border-[var(--cobalt-border)] bg-[var(--cobalt-soft)] text-[var(--cobalt)]';
}

export function GCodeSequencerPanel({
  lang,
  waypoints,
  onChangeWaypoints,
  validation,
  isPlaying,
  isActiveMode,
  playbackSample,
  onPlay,
  onPause,
  onStop,
  onJumpToStep,
}: GCodeSequencerPanelProps) {
  const t = I18N[lang];

  const handleUpdateWaypoint = (
    index: number,
    patch: Partial<GCodeWaypoint>,
  ) => {
    const next = waypoints.map((wp, idx) =>
      idx === index ? { ...wp, ...patch } : wp,
    );
    onChangeWaypoints(next);
  };

  const handleUpdateJoint = (
    index: number,
    axis: keyof GCodeWaypoint['angles'],
    value: number,
  ) => {
    const next = waypoints.map((wp, idx) =>
      idx === index
        ? { ...wp, angles: { ...wp.angles, [axis]: value } }
        : wp,
    );
    onChangeWaypoints(next);
  };

  const handleAddWaypoint = () => {
    const last = waypoints[waypoints.length - 1] ?? DEFAULT_GCODE_WAYPOINTS[0];
    const nextIdx = waypoints.length + 1;
    const added: GCodeWaypoint = {
      id: `wp-custom-${Date.now()}-${nextIdx}`,
      label: `Custom Pass ${nextIdx}`,
      command: 'G01',
      angles: {
        j1: Math.min(120, Math.max(-120, Math.round(last.angles.j1 + 8))),
        j2: Math.min(40, Math.max(0, last.angles.j2)),
        j3: Math.min(30, Math.max(0, last.angles.j3)),
        j4: last.angles.j4,
        j5: last.angles.j5,
        gripper: last.angles.gripper,
      },
      feedRateMmS: 175,
      dwellSec: 0,
    };
    onChangeWaypoints([...waypoints, added]);
  };

  const handleDeleteWaypoint = (index: number) => {
    if (waypoints.length <= 1) return;
    onChangeWaypoints(waypoints.filter((_, idx) => idx !== index));
  };

  const handleTestCollision = () => {
    const alreadyExists = waypoints.some((w) => w.id === UNSAFE_COLLISION_WAYPOINT.id);
    if (alreadyExists) return;
    onStop();
    onChangeWaypoints([...waypoints, { ...UNSAFE_COLLISION_WAYPOINT }]);
  };

  const handleResetSafe = () => {
    onStop();
    onChangeWaypoints(DEFAULT_GCODE_WAYPOINTS.map((w) => ({ ...w, angles: { ...w.angles } })));
  };

  const handleDownloadNc = () => {
    triggerTextDownload(
      validation.gcodeListing,
      'aeroforge-kr60-program.nc',
      'text/plain;charset=utf-8',
    );
  };

  const progressPct = Math.round(playbackSample.progress01 * 100);

  return (
    <section
      id="gcode-sequencer"
      data-testid="gcode-sequencer-section"
      className="border-b border-[var(--border)] bg-[var(--bg-subtle)] px-4 py-8 sm:px-6"
    >
      <div className="mx-auto max-w-[1360px]">
        {/* Section Header */}
        <div className="mb-5 flex flex-col justify-between gap-3 border-b border-[var(--border)] pb-4 lg:flex-row lg:items-end">
          <div>
            <div className="flex items-center gap-2">
              <span className="rounded-[2px] bg-[var(--cobalt)] px-1.5 py-0.5 font-mono-tech text-[10px] font-bold tracking-wider text-[var(--on-cobalt)]">
                SEC-02
              </span>
              <span className="font-mono-tech text-[11px] font-bold uppercase tracking-widest text-[var(--cobalt)]">
                {t.gcodeEyebrow}
              </span>
            </div>
            <h2 className="font-display mt-1.5 text-xl font-bold tracking-tight text-[var(--ink)] md:text-2xl">
              {t.gcodeTitle}
            </h2>
            <p className="mt-1 max-w-3xl text-sm text-[var(--ink-secondary)]">
              {t.gcodeDesc}
            </p>
          </div>

          {/* Primary Sequencer Transport & Safety Controls */}
          <div className="flex flex-wrap items-center gap-2">
            {!isPlaying ? (
              <button
                type="button"
                data-testid="gcode-play-btn"
                disabled={!validation.safeToExecute}
                onClick={onPlay}
                className={`inline-flex items-center gap-1.5 rounded-[4px] border px-3 py-2 font-mono-tech text-xs font-bold transition-colors ${
                  validation.safeToExecute
                    ? 'border-[var(--cobalt)] bg-[var(--cobalt)] text-[var(--on-cobalt)] hover:opacity-95 cursor-pointer'
                    : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] opacity-55 cursor-not-allowed'
                }`}
              >
                <PlayIcon className="h-3.5 w-3.5" />
                {t.gcodePlay}
              </button>
            ) : (
              <button
                type="button"
                data-testid="gcode-pause-btn"
                onClick={onPause}
                className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--amber)] bg-[var(--amber)] px-3 py-2 font-mono-tech text-xs font-bold text-[var(--on-amber)] hover:opacity-95 cursor-pointer"
              >
                <PauseIcon className="h-3.5 w-3.5" />
                {t.gcodePause}
              </button>
            )}

            <button
              type="button"
              data-testid="gcode-stop-btn"
              onClick={onStop}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--border-strong)] bg-[var(--surface)] px-2.5 py-2 font-mono-tech text-xs font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
            >
              <StopIcon className="h-3.5 w-3.5" />
              {t.gcodeStop}
            </button>

            <button
              type="button"
              data-testid="gcode-test-collision-btn"
              onClick={handleTestCollision}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--crimson)]/60 bg-[var(--crimson-soft)] px-2.5 py-2 font-mono-tech text-xs font-bold text-[var(--crimson-bright)] hover:bg-[var(--crimson)] hover:text-[var(--on-crimson)] cursor-pointer"
            >
              <AlertIcon className="h-3.5 w-3.5" />
              {t.gcodeTestCollision}
            </button>

            <button
              type="button"
              data-testid="gcode-reset-safe-btn"
              onClick={handleResetSafe}
              className="inline-flex items-center gap-1.5 rounded-[4px] border border-[var(--border)] bg-[var(--surface)] px-2.5 py-2 font-mono-tech text-xs font-bold text-[var(--ink-secondary)] hover:border-[var(--emerald)] hover:text-[var(--emerald-bright)] cursor-pointer"
            >
              <ResetIcon className="h-3.5 w-3.5" />
              {t.gcodeResetSafe}
            </button>
          </div>
        </div>

        {/* Safety Interlock Status Banner */}
        <div
          data-testid="gcode-safety-banner"
          className={`mb-4 rounded-[4px] border border-l-[4px] px-4 py-3 ${
            validation.safeToExecute
              ? 'border-[var(--emerald)]/50 border-l-[var(--emerald)] bg-[var(--emerald-soft)]'
              : 'border-[var(--crimson)] border-l-[var(--crimson)] bg-[var(--crimson-soft)]'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              {validation.safeToExecute ? (
                <ShieldCheckIcon className="h-4 w-4 shrink-0 text-[var(--emerald-bright)]" />
              ) : (
                <AlertIcon className="h-4 w-4 shrink-0 text-[var(--crimson-bright)]" />
              )}
              <span
                className={`font-mono-tech text-xs font-bold uppercase tracking-wider ${
                  validation.safeToExecute
                    ? 'text-[var(--emerald-bright)]'
                    : 'text-[var(--crimson-bright)]'
                }`}
              >
                {validation.safeToExecute ? t.gcodeSafeBanner : t.gcodeUnsafeBanner}
              </span>
            </div>

            <span className="font-mono-tech text-[11px] font-bold text-[var(--ink)]">
              MIN Z = {validation.minClearanceZMm.toFixed(1)} mm (GUARD &gt;= {TABLE_SAFETY_GUARD_Z_MM} mm)
            </span>
          </div>

          {validation.violations.length > 0 && (
            <ul
              data-testid="gcode-violations-list"
              className="mt-2 space-y-1 border-t border-[var(--crimson)]/30 pt-2 font-mono-tech text-[11px] text-[var(--crimson-bright)]"
            >
              {validation.violations.map((v, idx) => (
                <li key={`${v.waypointId}-${v.code}-${idx}`} className="flex items-start gap-2">
                  <span className="rounded-[2px] bg-[var(--crimson)] px-1.5 py-0.5 text-[9px] font-bold text-[var(--on-crimson)]">
                    {v.code}
                  </span>
                  <span>{lang === 'vi' ? v.messageVi : v.messageEn}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Cycle Telemetry Bar & Live Execution Progress */}
        <div className="mb-4 overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)]">
          <div className="grid grid-cols-2 divide-x divide-y divide-[var(--border)] font-mono-tech sm:grid-cols-4 sm:divide-y-0">
            <div className="p-3">
              <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">
                {t.gcodeCycleTime}
              </span>
              <span
                data-testid="gcode-cycle-time"
                className="text-base font-bold text-[var(--cobalt)]"
              >
                {validation.totalCycleTimeSec.toFixed(2)} s
              </span>
            </div>
            <div className="p-3">
              <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">
                {t.gcodePathLength}
              </span>
              <span className="text-base font-bold text-[var(--ink)]">
                {validation.totalPathLengthMm.toFixed(0)} mm
              </span>
            </div>
            <div className="p-3">
              <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">
                {t.gcodeLaserOn}
              </span>
              <span className="text-base font-bold text-[var(--amber-bright)]">
                {validation.laserOnDurationSec.toFixed(2)} s
              </span>
            </div>
            <div className="p-3">
              <span className="block text-[9px] font-semibold uppercase text-[var(--muted)]">
                {t.gcodeMinZ}
              </span>
              <span
                className={`text-base font-bold ${
                  validation.minClearanceZMm < TABLE_SAFETY_GUARD_Z_MM
                    ? 'text-[var(--crimson-bright)]'
                    : 'text-[var(--emerald-bright)]'
                }`}
              >
                {validation.minClearanceZMm.toFixed(1)} mm
              </span>
            </div>
          </div>

          {/* Live Playback Progress Track */}
          <div className="border-t border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
            <div className="mb-1.5 flex flex-wrap items-center justify-between gap-2 font-mono-tech text-[10px]">
              <div className="flex items-center gap-2">
                <span
                  data-testid="gcode-active-status"
                  className={`rounded-[2px] border px-1.5 py-0.5 font-bold uppercase ${
                    isPlaying
                      ? 'border-[var(--cobalt)] bg-[var(--cobalt)] text-[var(--on-cobalt)]'
                      : isActiveMode
                        ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber-bright)]'
                        : 'border-[var(--border)] bg-[var(--surface)] text-[var(--muted)]'
                  }`}
                >
                  {isPlaying ? 'EXECUTING LIVE' : isActiveMode ? 'PAUSED' : 'STANDBY'}
                </span>
                <span className="font-bold text-[var(--ink)]">
                  STEP N{(playbackSample.activeWaypointIndex + 1) * 10} · {playbackSample.activeCommand} ·{' '}
                  {playbackSample.activeLabel}
                </span>
              </div>
              <span className="font-bold text-[var(--ink-secondary)]">
                {playbackSample.elapsedSec.toFixed(2)}s / {validation.totalCycleTimeSec.toFixed(2)}s ({progressPct}%)
              </span>
            </div>
            <div
              data-testid="gcode-progress-bar"
              className="h-2.5 overflow-hidden rounded-[2px] border border-[var(--border)] bg-[var(--bg-inset)]"
            >
              <div
                className="h-full bg-[var(--cobalt)] transition-all duration-100"
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>
        </div>

        {/* Main Sequencer Grid: Editable Waypoint Matrix (8 cols) + ISO 6983 G-Code Listing (4 cols) */}
        <div className="grid gap-4 lg:grid-cols-12">
          {/* Editable Waypoint Table */}
          <div className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] lg:col-span-8">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <div className="flex items-center gap-2">
                <span className="h-2.5 w-1 bg-[var(--cobalt)]" aria-hidden="true" />
                <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                  6-Axis Trajectory Waypoints ({waypoints.length})
                </h3>
              </div>

              <button
                type="button"
                data-testid="gcode-add-waypoint-btn"
                onClick={handleAddWaypoint}
                className="inline-flex items-center gap-1 rounded-[4px] border border-[var(--cobalt)] bg-[var(--cobalt-soft)] px-2.5 py-1 font-mono-tech text-[10px] font-bold text-[var(--cobalt)] hover:bg-[var(--cobalt)] hover:text-[var(--on-cobalt)] cursor-pointer"
              >
                <PlusIcon className="h-3 w-3" />
                {t.gcodeAddStep}
              </button>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full min-w-[660px] border-collapse text-left font-mono-tech text-[11px]">
                <thead>
                  <tr className="border-b border-[var(--border)] bg-[var(--bg-subtle)] text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
                    <th className="px-2.5 py-2">BLK</th>
                    <th className="px-2 py-2">CMD</th>
                    <th className="px-2 py-2">LABEL</th>
                    <th className="px-1.5 py-2">J1°</th>
                    <th className="px-1.5 py-2">J2°</th>
                    <th className="px-1.5 py-2">J3°</th>
                    <th className="px-1.5 py-2">J4°</th>
                    <th className="px-2 py-2">FEED / DWELL</th>
                    <th className="px-2 py-2">Z CLEAR</th>
                    <th className="px-2 py-2 text-right">OPS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--border)]">
                  {waypoints.map((wp, idx) => {
                    const seg = validation.segments[idx];
                    const isCurrent = isActiveMode && playbackSample.activeWaypointIndex === idx;
                    const unsafe = seg ? !seg.isSafe : false;

                    return (
                      <tr
                        key={wp.id}
                        data-testid={`gcode-row-${idx}`}
                        className={`transition-colors ${
                          unsafe
                            ? 'bg-[var(--crimson-soft)]'
                            : isCurrent
                              ? 'bg-[var(--cobalt-soft)]'
                              : 'hover:bg-[var(--surface-elevated)]'
                        }`}
                      >
                        <td className="px-2.5 py-1.5">
                          <button
                            type="button"
                            onClick={() => onJumpToStep(idx)}
                            title="Jump 3D arm to step"
                            className={`rounded-[2px] border px-1.5 py-0.5 text-[10px] font-bold cursor-pointer ${
                              isCurrent
                                ? 'border-[var(--cobalt)] bg-[var(--cobalt)] text-[var(--on-cobalt)]'
                                : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--ink)] hover:border-[var(--cobalt)]'
                            }`}
                          >
                            N{(idx + 1) * 10}
                          </button>
                        </td>

                        <td className="px-2 py-1.5">
                          <select
                            aria-label={`Command for step ${idx + 1}`}
                            value={wp.command}
                            onChange={(e) =>
                              handleUpdateWaypoint(idx, {
                                command: e.target.value as GCodeCommand,
                                dwellSec: e.target.value === 'G04' ? Math.max(0.8, wp.dwellSec) : wp.dwellSec,
                              })
                            }
                            className={`rounded-[3px] border px-1.5 py-1 text-[10px] font-bold outline-none ${commandBadgeClass(
                              wp.command,
                            )}`}
                          >
                            {GCODE_COMMANDS.map((c) => (
                              <option key={c.code} value={c.code}>
                                {c.code} ({lang === 'vi' ? c.tagVi : c.tagEn})
                              </option>
                            ))}
                          </select>
                        </td>

                        <td className="px-2 py-1.5">
                          <input
                            type="text"
                            aria-label={`Label for step ${idx + 1}`}
                            value={wp.label}
                            onChange={(e) =>
                              handleUpdateWaypoint(idx, { label: e.target.value })
                            }
                            className="w-36 rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-1.5 py-1 text-[11px] font-semibold text-[var(--ink)] outline-none focus:border-[var(--cobalt)]"
                          />
                        </td>

                        {(['j1', 'j2', 'j3', 'j4'] as const).map((axis) => (
                          <td key={axis} className="px-1 py-1.5">
                            <input
                              type="number"
                              aria-label={`${axis.toUpperCase()} for step ${idx + 1}`}
                              value={wp.angles[axis]}
                              onChange={(e) =>
                                handleUpdateJoint(idx, axis, Number(e.target.value))
                              }
                              className="w-14 rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-1 py-1 text-right text-[11px] font-bold text-[var(--ink)] outline-none focus:border-[var(--cobalt)]"
                            />
                          </td>
                        ))}

                        <td className="px-2 py-1.5">
                          {wp.command === 'G04' ? (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="0.2"
                                min="0.2"
                                max="15"
                                aria-label={`Dwell seconds for step ${idx + 1}`}
                                value={wp.dwellSec}
                                onChange={(e) =>
                                  handleUpdateWaypoint(idx, {
                                    dwellSec: Number(e.target.value),
                                  })
                                }
                                className="w-14 rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-1 py-1 text-right text-[11px] font-bold text-[var(--emerald-bright)] outline-none focus:border-[var(--cobalt)]"
                              />
                              <span className="text-[9px] text-[var(--muted)]">s</span>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1">
                              <input
                                type="number"
                                step="10"
                                min="20"
                                max="800"
                                aria-label={`Feed rate for step ${idx + 1}`}
                                value={wp.feedRateMmS}
                                onChange={(e) =>
                                  handleUpdateWaypoint(idx, {
                                    feedRateMmS: Number(e.target.value),
                                  })
                                }
                                className="w-14 rounded-[3px] border border-[var(--border)] bg-[var(--surface)] px-1 py-1 text-right text-[11px] font-bold text-[var(--ink)] outline-none focus:border-[var(--cobalt)]"
                              />
                              <span className="text-[9px] text-[var(--muted)]">mm/s</span>
                            </div>
                          )}
                        </td>

                        <td className="px-2 py-1.5">
                          <span
                            className={`inline-block rounded-[2px] border px-1.5 py-0.5 text-[10px] font-bold ${
                              unsafe
                                ? 'border-[var(--crimson)] bg-[var(--crimson)] text-[var(--on-crimson)]'
                                : 'border-[var(--emerald)]/40 bg-[var(--emerald-soft)] text-[var(--emerald-bright)]'
                            }`}
                          >
                            {seg ? `${seg.clearanceZMm.toFixed(0)}mm` : '—'}
                          </span>
                        </td>

                        <td className="px-2 py-1.5 text-right">
                          <div className="inline-flex items-center gap-1">
                            <button
                              type="button"
                              aria-label={`Move step ${idx + 1} up`}
                              disabled={idx === 0}
                              onClick={() =>
                                onChangeWaypoints(reorderWaypoints(waypoints, idx, idx - 1))
                              }
                              className="rounded-[3px] border border-[var(--border)] bg-[var(--bg-subtle)] p-1 text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUpIcon className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Move step ${idx + 1} down`}
                              disabled={idx === waypoints.length - 1}
                              onClick={() =>
                                onChangeWaypoints(reorderWaypoints(waypoints, idx, idx + 1))
                              }
                              className="rounded-[3px] border border-[var(--border)] bg-[var(--bg-subtle)] p-1 text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDownIcon className="h-3 w-3" />
                            </button>
                            <button
                              type="button"
                              aria-label={`Delete step ${idx + 1}`}
                              disabled={waypoints.length <= 1}
                              onClick={() => handleDeleteWaypoint(idx)}
                              className="rounded-[3px] border border-[var(--border)] bg-[var(--bg-subtle)] p-1 text-[var(--crimson-bright)] hover:border-[var(--crimson)] hover:bg-[var(--crimson-soft)] disabled:opacity-35 cursor-pointer"
                            >
                              <TrashIcon className="h-3 w-3" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* ISO 6983 G-Code Listing Dossier */}
          <div className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] lg:col-span-4">
            <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-4 py-2.5">
              <div className="flex items-center gap-1.5">
                <CodeTerminalIcon className="h-4 w-4 text-[var(--cobalt)]" />
                <h3 className="font-display text-sm font-bold text-[var(--ink)]">
                  {t.gcodeListingTitle}
                </h3>
              </div>
              <button
                type="button"
                data-testid="gcode-download-nc-btn"
                onClick={handleDownloadNc}
                className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--border-strong)] bg-[var(--surface)] px-2 py-1 font-mono-tech text-[10px] font-bold text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)] cursor-pointer"
              >
                <DownloadIcon className="h-3 w-3" />
                {t.gcodeDownloadNc}
              </button>
            </div>

            <div className="flex flex-1 flex-col justify-between p-3.5">
              <pre
                data-testid="gcode-listing-pre"
                className="max-h-[300px] overflow-auto rounded-[4px] border border-[var(--border)] bg-[var(--cad-viewport-bg)] p-3 font-mono-tech text-[10.5px] leading-relaxed text-[#e2e8f0]"
              >
                {validation.gcodeListing}
              </pre>

              <div className="mt-3 rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)] p-2.5 font-mono-tech text-[10px] text-[var(--ink-secondary)]">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-[var(--ink)]">POST-PROCESSOR</span>
                  <span className="text-[var(--cobalt)]">KR-60 / ISO 6983</span>
                </div>
                <p className="mt-1 leading-relaxed">
                  {lang === 'vi'
                    ? 'Tọa độ Z là khoảng sáng trục đứng trên mặt bàn gá (giới hạn an toàn Z >= 120mm). Chế độ G00 tự động ngắt khóa tia laser.'
                    : 'Z denotes vertical clearance above the tooling table (safety guard Z >= 120mm). G00 rapid moves enforce hardware laser-off interlock.'}
                </p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

export default GCodeSequencerPanel;
