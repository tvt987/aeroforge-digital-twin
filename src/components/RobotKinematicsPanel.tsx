import { FAULT_CATALOG, IK_TARGET_PRESETS } from '../data/factoryCatalog';
import { I18N, STAGE_LABELS } from '../data/i18n';
import { JOINT_LIMITS_DEG, JOINT_RATED_TORQUE_NM } from '../engines/kinematics';
import type {
  ActiveFaults,
  AutoCycleStageId,
  FaultId,
  ForwardKinematicsResult,
  IkPresetId,
  JointAnglesDeg,
  Lang,
  RobotControlMode,
} from '../types/factory';
import { AlertIcon, ResetIcon, RobotArmIcon } from './Icons';

interface RobotKinematicsPanelProps {
  lang: Lang;
  mode: RobotControlMode;
  onModeChange: (mode: RobotControlMode) => void;
  angles: JointAnglesDeg;
  onJointChange: (key: keyof JointAnglesDeg, value: number) => void;
  onSelectIkPreset: (presetId: IkPresetId) => void;
  activeIkPreset: IkPresetId | null;
  fk: ForwardKinematicsResult;
  autoStage: AutoCycleStageId;
  isWelding: boolean;
  activeFaults: ActiveFaults;
  onToggleFault: (faultId: FaultId) => void;
  onClearFaults: () => void;
}

const JOINT_META: Array<{
  key: keyof JointAnglesDeg;
  label: string;
  unit: string;
  min: number;
  max: number;
}> = [
  { key: 'j1', label: 'J1 Base Yaw', unit: '°', min: JOINT_LIMITS_DEG.j1.min, max: JOINT_LIMITS_DEG.j1.max },
  { key: 'j2', label: 'J2 Shoulder', unit: '°', min: JOINT_LIMITS_DEG.j2.min, max: JOINT_LIMITS_DEG.j2.max },
  { key: 'j3', label: 'J3 Elbow', unit: '°', min: JOINT_LIMITS_DEG.j3.min, max: JOINT_LIMITS_DEG.j3.max },
  { key: 'j4', label: 'J4 Wrist Pitch', unit: '°', min: JOINT_LIMITS_DEG.j4.min, max: JOINT_LIMITS_DEG.j4.max },
  { key: 'j5', label: 'J5 Wrist Roll', unit: '°', min: JOINT_LIMITS_DEG.j5.min, max: JOINT_LIMITS_DEG.j5.max },
  { key: 'gripper', label: 'Gripper Jaw', unit: '%', min: 0, max: 100 },
];

export function RobotKinematicsPanel({
  lang,
  mode,
  onModeChange,
  angles,
  onJointChange,
  onSelectIkPreset,
  activeIkPreset,
  fk,
  autoStage,
  isWelding,
  activeFaults,
  onToggleFault,
  onClearFaults,
}: RobotKinematicsPanelProps) {
  const t = I18N[lang];
  const anyFault = Object.values(activeFaults).some(Boolean);

  return (
    <aside className="flex flex-col overflow-hidden rounded-[6px] border border-[var(--border-strong)] bg-[var(--surface)] shadow-xs">
      {/* Structured DIN Panel Title Strip */}
      <div className="flex items-start justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-3.5 py-2.5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <span className="h-2.5 w-1 bg-[var(--cobalt)]" aria-hidden="true" />
            <span className="font-mono-tech text-[9px] font-bold uppercase tracking-widest text-[var(--cobalt)]">
              MOD-01B // KINEMATICS
            </span>
          </div>
          <div className="mt-0.5 flex items-center gap-1.5">
            <RobotArmIcon className="h-4 w-4 shrink-0 text-[var(--amber)]" />
            <h2 className="font-display truncate text-sm font-bold tracking-tight text-[var(--ink)]">
              {t.robotTitle}
            </h2>
          </div>
          <p className="font-mono-tech mt-0.5 truncate text-[10px] uppercase tracking-wider text-[var(--muted)]">
            {t.robotSubtitle}
          </p>
        </div>

        <span
          data-testid="robot-mode-badge"
          className={`shrink-0 rounded-[3px] border px-1.5 py-0.5 font-mono-tech text-[9px] font-bold uppercase ${
            isWelding
              ? 'border-[var(--cobalt)] bg-[var(--cobalt-soft)] text-[var(--cobalt-bright)]'
              : mode === 'gcode'
                ? 'border-[var(--emerald)] bg-[var(--emerald-soft)] text-[var(--emerald-bright)]'
                : 'border-[var(--border-strong)] bg-[var(--surface)] text-[var(--ink-secondary)]'
          }`}
        >
          {mode === 'auto'
            ? STAGE_LABELS[autoStage][lang]
            : mode === 'gcode'
              ? 'G-CODE CNC'
              : 'MANUAL IK'}
        </span>
      </div>

      {/* Body Controls */}
      <div className="flex flex-1 flex-col justify-between gap-3 p-3.5">
        {/* Mode Switcher */}
        <div
          className="grid grid-cols-3 gap-1 rounded-[4px] border border-[var(--border)] bg-[var(--bg-inset)] p-1"
          role="group"
          aria-label="Robot control mode"
        >
          <button
            type="button"
            data-testid="robot-mode-auto"
            aria-pressed={mode === 'auto'}
            onClick={() => onModeChange('auto')}
            className={`rounded-[3px] px-1.5 py-1.5 font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
              mode === 'auto'
                ? 'bg-[var(--cobalt)] text-[var(--on-cobalt)]'
                : 'text-[var(--ink-secondary)] hover:bg-[var(--surface)] hover:text-[var(--ink)]'
            }`}
          >
            {t.modeAuto}
          </button>
          <button
            type="button"
            data-testid="robot-mode-manual"
            aria-pressed={mode === 'manual'}
            onClick={() => onModeChange('manual')}
            className={`rounded-[3px] px-1.5 py-1.5 font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
              mode === 'manual'
                ? 'bg-[var(--amber)] text-[var(--on-amber)]'
                : 'text-[var(--ink-secondary)] hover:bg-[var(--surface)] hover:text-[var(--ink)]'
            }`}
          >
            {t.modeManual}
          </button>
          <button
            type="button"
            data-testid="robot-mode-gcode"
            aria-pressed={mode === 'gcode'}
            onClick={() => onModeChange('gcode')}
            className={`rounded-[3px] px-1.5 py-1.5 font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
              mode === 'gcode'
                ? 'bg-[var(--emerald)] text-[var(--on-emerald)]'
                : 'text-[var(--ink-secondary)] hover:bg-[var(--surface)] hover:text-[var(--ink)]'
            }`}
          >
            {t.modeGcode}
          </button>
        </div>

        {/* 1-Click IK Target Presets */}
        <div>
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {t.ikPresets}
            </span>
            {isWelding && (
              <span className="rounded-[2px] bg-[var(--cobalt-soft)] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-[var(--cobalt)]">
                {t.weldActive}
              </span>
            )}
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {IK_TARGET_PRESETS.map((preset) => {
              const active = mode === 'manual' && activeIkPreset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  data-testid={`ik-preset-${preset.id}`}
                  onClick={() => onSelectIkPreset(preset.id)}
                  className={`rounded-[4px] border px-2 py-1.5 text-center font-mono-tech text-[10px] font-bold transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--amber)] bg-[var(--amber-soft)] text-[var(--amber-bright)]'
                      : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--cobalt)] hover:text-[var(--ink)]'
                  }`}
                >
                  {lang === 'vi' ? preset.labelVi : preset.labelEn}
                </button>
              );
            })}
          </div>
        </div>

        {/* Live End-Effector (X, Y, Z) mm DIN Coordinate Matrix */}
        <div className="overflow-hidden rounded-[4px] border border-[var(--border)] bg-[var(--bg-subtle)]">
          <div className="flex items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--surface-elevated)] px-2.5 py-1.5">
            <span className="font-mono-tech text-[9px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {t.endEffector}
            </span>
            <span
              className={`font-mono-tech text-[9px] font-bold uppercase ${
                fk.withinEnvelope ? 'text-[var(--emerald-bright)]' : 'text-[var(--amber-bright)]'
              }`}
            >
              {fk.withinEnvelope ? t.envelopeOk : t.envelopeWarn}
            </span>
          </div>
          <div className="grid grid-cols-3 divide-x divide-[var(--border)] font-mono-tech">
            <div className="bg-[var(--surface)] px-2.5 py-1.5">
              <span className="block text-[9px] font-semibold text-[var(--muted)]">X-AXIS</span>
              <span data-testid="ee-coord-x" className="text-xs font-bold text-[var(--cobalt)]">
                {fk.endEffectorMm.x.toFixed(0)}
              </span>
            </div>
            <div className="bg-[var(--surface)] px-2.5 py-1.5">
              <span className="block text-[9px] font-semibold text-[var(--muted)]">Y-ELEV</span>
              <span data-testid="ee-coord-y" className="text-xs font-bold text-[var(--emerald-bright)]">
                {fk.endEffectorMm.y.toFixed(0)}
              </span>
            </div>
            <div className="bg-[var(--surface)] px-2.5 py-1.5">
              <span className="block text-[9px] font-semibold text-[var(--muted)]">Z-DEPTH</span>
              <span data-testid="ee-coord-z" className="text-xs font-bold text-[var(--amber-bright)]">
                {fk.endEffectorMm.z.toFixed(0)}
              </span>
            </div>
          </div>
        </div>

        {/* 6-Axis Joint Sliders + Live Servo Torque Nm */}
        <div className="space-y-2">
          <div className="flex items-center justify-between border-b border-[var(--border)] pb-1">
            <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
              {t.jointControls}
            </span>
            <span className="font-mono-tech text-[10px] text-[var(--muted)]">
              {t.jointTorque}
            </span>
          </div>

          <div className="space-y-2">
            {JOINT_META.map((jm) => {
              const val = angles[jm.key];
              const torqueNm =
                jm.key === 'gripper'
                  ? null
                  : fk.jointTorquesNm[jm.key];
              const rated =
                jm.key === 'gripper'
                  ? 100
                  : JOINT_RATED_TORQUE_NM[jm.key];
              const torquePct = torqueNm !== null ? Math.min(100, Math.round((torqueNm / rated) * 100)) : null;

              return (
                <div key={jm.key} className="space-y-0.5">
                  <div className="flex items-center justify-between font-mono-tech text-[10px]">
                    <label htmlFor={`slider-${jm.key}`} className="font-semibold text-[var(--ink-secondary)]">
                      {jm.label}
                    </label>
                    <div className="flex items-center gap-2">
                      {torqueNm !== null && (
                        <span
                          className={`text-[9px] font-semibold ${
                            (torquePct ?? 0) > 78 ? 'text-[var(--crimson-bright)]' : 'text-[var(--muted)]'
                          }`}
                        >
                          {torqueNm.toFixed(0)} Nm
                        </span>
                      )}
                      <span className="w-12 rounded-[2px] border border-[var(--border)] bg-[var(--bg-subtle)] px-1 py-0.5 text-right text-[10px] font-bold text-[var(--ink)]">
                        {val.toFixed(jm.key === 'gripper' ? 0 : 1)}
                        {jm.unit}
                      </span>
                    </div>
                  </div>
                  <input
                    id={`slider-${jm.key}`}
                    data-testid={`joint-slider-${jm.key}`}
                    type="range"
                    min={jm.min}
                    max={jm.max}
                    step={jm.key === 'gripper' ? 1 : 0.5}
                    value={val}
                    onChange={(e) => {
                      if (mode !== 'manual') onModeChange('manual');
                      onJointChange(jm.key, Number(e.target.value));
                    }}
                    className={`af-slider ${
                      jm.key === 'gripper'
                        ? 'af-slider-emerald'
                        : mode === 'manual'
                          ? 'af-slider-amber'
                          : ''
                    }`}
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Quick Live Industrial Fault Injection Interlocks */}
        <div className="border-t border-[var(--border)] pt-2.5">
          <div className="mb-1.5 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <AlertIcon className="h-3.5 w-3.5 text-[var(--crimson)]" />
              <span className="font-mono-tech text-[10px] font-bold uppercase tracking-wider text-[var(--muted)]">
                {t.quickFaults}
              </span>
            </div>
            {anyFault && (
              <button
                type="button"
                data-testid="quick-clear-faults"
                onClick={onClearFaults}
                className="inline-flex items-center gap-1 rounded-[3px] border border-[var(--emerald)] bg-[var(--emerald-soft)] px-1.5 py-0.5 font-mono-tech text-[9px] font-bold text-[var(--emerald-bright)] hover:bg-[var(--emerald)] hover:text-[var(--on-emerald)] cursor-pointer"
              >
                <ResetIcon className="h-2.5 w-2.5" />
                RESET
              </button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-1.5">
            {FAULT_CATALOG.map((flt) => {
              const active = activeFaults[flt.id];
              return (
                <button
                  key={flt.id}
                  type="button"
                  data-testid={`quick-fault-${flt.id}`}
                  aria-pressed={active}
                  onClick={() => onToggleFault(flt.id)}
                  className={`flex items-center gap-1.5 rounded-[4px] border px-2 py-1.5 text-left font-mono-tech text-[10px] font-bold leading-tight transition-colors cursor-pointer ${
                    active
                      ? 'border-[var(--crimson)] bg-[var(--crimson-soft)] text-[var(--crimson-bright)]'
                      : 'border-[var(--border)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--ink)]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 shrink-0 rounded-[1px] ${
                      active ? 'bg-[var(--crimson)]' : 'bg-[var(--border-strong)]'
                    }`}
                    aria-hidden="true"
                  />
                  <span className="block truncate">
                    {lang === 'vi' ? flt.shortTagVi : flt.shortTagEn}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </aside>
  );
}
