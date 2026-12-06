// ============================================================================
// AEROFORGE WAVE 18 — LIVING WORLD ACTIVITY CHOREOGRAPHY DIRECTOR
// Pure deterministic TypeScript engine (zero Three.js imports) driving:
//  - 4 interactive aerospace test-cell choreography phases + Auto-Cycle loop
//  - Lead Aerospace Quality Engineer (seated console observer) posture & cues
//  - Robotics Calibration Technician (standing metrology operator) laser QC
//  - Dynamic CNC thermal plume rings, cyan laser sweep, & emerald sign-off halo
// ============================================================================

export type LivingActivityPhaseId = 'pre-check' | 'machining' | 'laser-qc' | 'sign-off';

export type EngineerPostureId =
  | 'observing'
  | 'typing-focused'
  | 'approving-tablet'
  | 'logging-pass';

export type TechnicianPostureId =
  | 'standby'
  | 'clear-stance'
  | 'scanning-laser'
  | 'approve-salute';

export interface LivingActivityPhaseSpec {
  readonly id: LivingActivityPhaseId;
  readonly stepNumber: 1 | 2 | 3 | 4;
  readonly code: string;
  readonly labelEn: string;
  readonly labelVi: string;
  readonly shortBadgeEn: string;
  readonly shortBadgeVi: string;
  readonly actorCueEn: string;
  readonly actorCueVi: string;
  readonly accentHex: string;
  readonly accentHexNum: number;
  readonly durationSec: number;
  readonly targetSpindleBoost: number;
  readonly thermalHaloIntensity: number;
  readonly laserScanIntensity: number;
  readonly verifyRingIntensity: number;
  readonly engineerPosture: EngineerPostureId;
  readonly technicianPosture: TechnicianPostureId;
}

export const LIVING_ACTIVITY_PHASES: readonly LivingActivityPhaseSpec[] = [
  {
    id: 'pre-check',
    stepNumber: 1,
    code: '01',
    labelEn: 'Pre-Check',
    labelVi: 'Kỹ Sư Quan Sát',
    shortBadgeEn: 'SCADA OBSERVE',
    shortBadgeVi: 'GIÁM SÁT SCADA',
    actorCueEn: 'Lead Engineer reviewing live SCADA screens · Calibration Tech ready',
    actorCueVi: 'Kỹ sư trưởng theo dõi màn hình SCADA · Kỹ thuật viên sẵn sàng',
    accentHex: '#38bdf8',
    accentHexNum: 0x38bdf8,
    durationSec: 5.5,
    targetSpindleBoost: 1.0,
    thermalHaloIntensity: 0.14,
    laserScanIntensity: 0.12,
    verifyRingIntensity: 0.0,
    engineerPosture: 'observing',
    technicianPosture: 'standby',
  },
  {
    id: 'machining',
    stepNumber: 2,
    code: '02',
    labelEn: 'Machining',
    labelVi: 'Gia Công & Spool',
    shortBadgeEn: '5X SPOOL ACTIVE',
    shortBadgeVi: 'PHAY 5 TRỤC',
    actorCueEn: 'Blisk high-RPM spool · Amber thermal halo pulsing · Engineer typing',
    actorCueVi: 'Cánh tuabin quay tốc độ cao · Vòng nhiệt cam phát sáng · Kỹ sư hiệu chỉnh',
    accentHex: '#f59e0b',
    accentHexNum: 0xf59e0b,
    durationSec: 5.5,
    targetSpindleBoost: 3.2,
    thermalHaloIntensity: 1.0,
    laserScanIntensity: 0.0,
    verifyRingIntensity: 0.0,
    engineerPosture: 'typing-focused',
    technicianPosture: 'clear-stance',
  },
  {
    id: 'laser-qc',
    stepNumber: 3,
    code: '03',
    labelEn: 'Laser QC',
    labelVi: 'Quét Laser QC',
    shortBadgeEn: 'CYAN METROLOGY',
    shortBadgeVi: 'ĐO KIỂM LASER',
    actorCueEn: 'Technician sweeping cyan metrology fan · Engineer verifying tolerances',
    actorCueVi: 'Kỹ thuật viên quét chùm tia laser cyan · Kỹ sư gật đầu xác nhận',
    accentHex: '#22d3ee',
    accentHexNum: 0x22d3ee,
    durationSec: 5.5,
    targetSpindleBoost: 0.65,
    thermalHaloIntensity: 0.15,
    laserScanIntensity: 1.0,
    verifyRingIntensity: 0.0,
    engineerPosture: 'approving-tablet',
    technicianPosture: 'scanning-laser',
  },
  {
    id: 'sign-off',
    stepNumber: 4,
    code: '04',
    labelEn: 'Sign-Off',
    labelVi: 'Nghiệm Thu Lô',
    shortBadgeEn: 'BATCH CERTIFIED',
    shortBadgeVi: 'ĐẠT CHUẨN LÔ',
    actorCueEn: 'Emerald verification ring active · Tech approval · Engineer logs pass',
    actorCueVi: 'Vòng xanh nghiệm thu sáng rõ · Kỹ thuật viên duyệt · Kỹ sư chốt lô',
    accentHex: '#10b981',
    accentHexNum: 0x10b981,
    durationSec: 5.5,
    targetSpindleBoost: 0.45,
    thermalHaloIntensity: 0.0,
    laserScanIntensity: 0.0,
    verifyRingIntensity: 1.0,
    engineerPosture: 'logging-pass',
    technicianPosture: 'approve-salute',
  },
] as const;

const PHASE_MAP: Record<LivingActivityPhaseId, LivingActivityPhaseSpec> = {
  'pre-check': LIVING_ACTIVITY_PHASES[0],
  machining: LIVING_ACTIVITY_PHASES[1],
  'laser-qc': LIVING_ACTIVITY_PHASES[2],
  'sign-off': LIVING_ACTIVITY_PHASES[3],
};

export const PHASE_TRANSITION_DURATION_SEC = 0.65;

export interface LivingActivityDirectorState {
  activePhase: LivingActivityPhaseId;
  previousPhase: LivingActivityPhaseId;
  autoCycle: boolean;
  phaseElapsedSec: number;
  totalElapsedSec: number;
  transitionProgress01: number;
  cycleCount: number;
  signedOffBatches: number;
  laserScanSweep01: number;
  laserDeviationUm: number;
  spindleSpeedMultiplier: number;
  thermalHaloLevel: number;
  laserScanLevel: number;
  verifyRingLevel: number;
}

export interface LivingActivityTelemetrySummary {
  readonly phaseId: LivingActivityPhaseId;
  readonly phaseCode: string;
  readonly stepNumber: 1 | 2 | 3 | 4;
  readonly spindleBoostPct: number;
  readonly toleranceUm: number;
  readonly scanCoveragePct: number;
  readonly certifiedBatches: number;
  readonly batchVerdict: 'OBSERVING' | 'CUTTING' | 'SCANNING' | 'CERTIFIED';
}

export function getLivingActivityPhaseSpec(id: LivingActivityPhaseId): LivingActivityPhaseSpec {
  return PHASE_MAP[id];
}

export function getNextLivingActivityPhase(id: LivingActivityPhaseId): LivingActivityPhaseId {
  const idx = LIVING_ACTIVITY_PHASES.findIndex((p) => p.id === id);
  const nextIdx = (idx + 1) % LIVING_ACTIVITY_PHASES.length;
  return LIVING_ACTIVITY_PHASES[nextIdx].id;
}

export function createInitialLivingActivityState(
  initialPhase: LivingActivityPhaseId = 'pre-check',
  autoCycle = false,
): LivingActivityDirectorState {
  const spec = getLivingActivityPhaseSpec(initialPhase);
  return {
    activePhase: initialPhase,
    previousPhase: initialPhase,
    autoCycle,
    phaseElapsedSec: 0,
    totalElapsedSec: 0,
    transitionProgress01: 1,
    cycleCount: 0,
    signedOffBatches: 14,
    laserScanSweep01: 0.5,
    laserDeviationUm: 2.4,
    spindleSpeedMultiplier: spec.targetSpindleBoost,
    thermalHaloLevel: spec.thermalHaloIntensity,
    laserScanLevel: spec.laserScanIntensity,
    verifyRingLevel: spec.verifyRingIntensity,
  };
}

export function selectLivingActivityPhase(
  state: LivingActivityDirectorState,
  nextPhase: LivingActivityPhaseId,
  options?: { disableAutoCycle?: boolean },
): LivingActivityDirectorState {
  const disableAuto = options?.disableAutoCycle ?? true;
  if (state.activePhase === nextPhase) {
    return {
      ...state,
      autoCycle: disableAuto ? false : state.autoCycle,
    };
  }

  const incrementSignOff = nextPhase === 'sign-off' ? 1 : 0;
  return {
    ...state,
    previousPhase: state.activePhase,
    activePhase: nextPhase,
    autoCycle: disableAuto ? false : state.autoCycle,
    phaseElapsedSec: 0,
    transitionProgress01: 0,
    signedOffBatches: state.signedOffBatches + incrementSignOff,
  };
}

export function toggleLivingActivityAutoCycle(
  state: LivingActivityDirectorState,
  forceValue?: boolean,
): LivingActivityDirectorState {
  const nextAuto = typeof forceValue === 'boolean' ? forceValue : !state.autoCycle;
  return {
    ...state,
    autoCycle: nextAuto,
    phaseElapsedSec: nextAuto ? 0 : state.phaseElapsedSec,
  };
}

function clampDt(rawDtSec: number): number {
  if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) {
    return 0;
  }
  return rawDtSec > 0.05 ? 0.05 : rawDtSec;
}

function expDamp(current: number, target: number, speed: number, dt: number): number {
  const alpha = 1 - Math.exp(-speed * dt);
  return current + (target - current) * alpha;
}

/**
 * Zero-allocation in-place stepper for the 60 FPS requestAnimationFrame stage loop.
 * Returns whether the active choreography phase automatically advanced.
 */
export function stepLivingActivityInPlace(
  state: LivingActivityDirectorState,
  rawDtSec: number,
): { phaseChanged: boolean } {
  const dt = clampDt(rawDtSec);
  if (dt === 0) {
    return { phaseChanged: false };
  }

  state.totalElapsedSec += dt;
  state.phaseElapsedSec += dt;
  state.transitionProgress01 = Math.min(
    1,
    state.transitionProgress01 + dt / PHASE_TRANSITION_DURATION_SEC,
  );

  let phaseChanged = false;
  const currentSpec = getLivingActivityPhaseSpec(state.activePhase);

  if (state.autoCycle && state.phaseElapsedSec >= currentSpec.durationSec) {
    const nextPhase = getNextLivingActivityPhase(state.activePhase);
    state.previousPhase = state.activePhase;
    state.activePhase = nextPhase;
    state.phaseElapsedSec = 0;
    state.transitionProgress01 = 0;
    phaseChanged = true;

    if (nextPhase === 'pre-check') {
      state.cycleCount += 1;
    }
    if (nextPhase === 'sign-off') {
      state.signedOffBatches += 1;
    }
  }

  const activeSpec = getLivingActivityPhaseSpec(state.activePhase);

  state.spindleSpeedMultiplier = expDamp(
    state.spindleSpeedMultiplier,
    activeSpec.targetSpindleBoost,
    5.4,
    dt,
  );
  state.thermalHaloLevel = expDamp(
    state.thermalHaloLevel,
    activeSpec.thermalHaloIntensity,
    6.2,
    dt,
  );
  state.laserScanLevel = expDamp(
    state.laserScanLevel,
    activeSpec.laserScanIntensity,
    7.0,
    dt,
  );
  state.verifyRingLevel = expDamp(
    state.verifyRingLevel,
    activeSpec.verifyRingIntensity,
    6.5,
    dt,
  );

  if (state.activePhase === 'laser-qc') {
    state.laserScanSweep01 = 0.5 + 0.5 * Math.sin(state.totalElapsedSec * 2.8);
    state.laserDeviationUm =
      Math.round((2.6 + Math.sin(state.totalElapsedSec * 3.4) * 0.7) * 10) / 10;
  } else if (state.activePhase === 'sign-off') {
    state.laserScanSweep01 = expDamp(state.laserScanSweep01, 0.5, 4.0, dt);
    state.laserDeviationUm = 1.9;
  } else if (state.activePhase === 'machining') {
    state.laserScanSweep01 = expDamp(state.laserScanSweep01, 0.5, 4.0, dt);
    state.laserDeviationUm = 3.8;
  } else {
    state.laserScanSweep01 = 0.5 + 0.14 * Math.sin(state.totalElapsedSec * 1.1);
    state.laserDeviationUm = 2.4;
  }

  return { phaseChanged };
}

/**
 * Pure immutable step wrapper for deterministic unit tests and React reducers.
 */
export function stepLivingActivityDirector(
  state: LivingActivityDirectorState,
  rawDtSec: number,
): { state: LivingActivityDirectorState; phaseChanged: boolean } {
  const next: LivingActivityDirectorState = { ...state };
  const { phaseChanged } = stepLivingActivityInPlace(next, rawDtSec);
  return { state: next, phaseChanged };
}

export function computeLivingActivityTelemetry(
  state: LivingActivityDirectorState,
): LivingActivityTelemetrySummary {
  const spec = getLivingActivityPhaseSpec(state.activePhase);
  const scanCoveragePct =
    state.activePhase === 'laser-qc'
      ? Math.min(100, Math.round(35 + state.phaseElapsedSec * 14))
      : state.activePhase === 'sign-off'
        ? 100
        : 0;

  const batchVerdict: LivingActivityTelemetrySummary['batchVerdict'] =
    state.activePhase === 'sign-off'
      ? 'CERTIFIED'
      : state.activePhase === 'laser-qc'
        ? 'SCANNING'
        : state.activePhase === 'machining'
          ? 'CUTTING'
          : 'OBSERVING';

  return {
    phaseId: state.activePhase,
    phaseCode: spec.code,
    stepNumber: spec.stepNumber,
    spindleBoostPct: Math.round(state.spindleSpeedMultiplier * 100),
    toleranceUm: state.laserDeviationUm,
    scanCoveragePct,
    certifiedBatches: state.signedOffBatches,
    batchVerdict,
  };
}
