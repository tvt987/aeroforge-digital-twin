// ============================================================================
// AEROFORGE WAVE 19C — GUIDED CINEMATIC CAMERA TOUR DIRECTOR
// Pure deterministic TypeScript engine (zero Three.js imports, zero GC allocs)
// Glides smoothly across 4 aerospace smart-factory landmarks:
//  1. Seated Lead Engineer & Control Console
//  2. 5-Axis Aerospace CNC Spindle
//  3. Laser QC Inspector & Conveyor
//  4. Full Smart Factory Floor
// ============================================================================

import type { LivingActivityPhaseId } from './livingActivityDirector';

export type GuidedTourStopId =
  | 'engineer-console'
  | 'cnc-spindle'
  | 'laser-qc-conveyor'
  | 'factory-floor';

export type Vec3Tuple = readonly [number, number, number];

export interface GuidedTourStopSpec {
  readonly id: GuidedTourStopId;
  readonly stepNumber: 1 | 2 | 3 | 4;
  readonly code: string;
  readonly labelEn: string;
  readonly labelVi: string;
  readonly subtitleEn: string;
  readonly subtitleVi: string;
  readonly position: Vec3Tuple;
  readonly target: Vec3Tuple;
  readonly durationSec: number;
  readonly orbitArcRad: number;
  readonly linkedPhase: LivingActivityPhaseId;
}

export const TOUR_TRANSITION_DURATION_SEC = 1.15;

export const GUIDED_TOUR_STOPS: readonly GuidedTourStopSpec[] = [
  {
    id: 'engineer-console',
    stepNumber: 1,
    code: '1/4',
    labelEn: 'Lead Engineer & Console',
    labelVi: 'Kỹ Sư Trưởng & Bàn SCADA',
    subtitleEn: 'Seated Lead Quality Engineer at illuminated dual-display glass console',
    subtitleVi: 'Kỹ sư chất lượng tại bàn điều khiển kính SCADA hai màn hình',
    position: [1.55, 2.28, 0.58],
    target: [2.92, 1.18, -1.08],
    durationSec: 5.5,
    orbitArcRad: 0.14,
    linkedPhase: 'pre-check',
  },
  {
    id: 'cnc-spindle',
    stepNumber: 2,
    code: '2/4',
    labelEn: '5-Axis CNC Spindle',
    labelVi: 'Trục Chính CNC 5 Trục',
    subtitleEn: 'High-RPM titanium blisk spindle, plasma arc & amber thermal plume',
    subtitleVi: 'Trục chính phay cánh tuabin titan, tia plasma & vòng nhiệt cam',
    position: [1.45, 2.68, 3.35],
    target: [-0.88, 1.24, -0.78],
    durationSec: 5.5,
    orbitArcRad: -0.16,
    linkedPhase: 'machining',
  },
  {
    id: 'laser-qc-conveyor',
    stepNumber: 3,
    code: '3/4',
    labelEn: 'Laser QC & Conveyor',
    labelVi: 'Quét Laser QC & Băng Tải',
    subtitleEn: 'Calibration technician sweeping cyan metrology fan beside live conveyor',
    subtitleVi: 'Kỹ thuật viên quét laser đo kiểm cyan cạnh băng tải kiểm định',
    position: [-1.52, 2.28, 3.85],
    target: [-3.22, 1.14, 0.56],
    durationSec: 5.5,
    orbitArcRad: 0.16,
    linkedPhase: 'laser-qc',
  },
  {
    id: 'factory-floor',
    stepNumber: 4,
    code: '4/4',
    labelEn: 'Full Smart Factory Floor',
    labelVi: 'Toàn Cảnh Xưởng Thông Minh',
    subtitleEn: 'Complete aerospace fab bay: KR-60 cell, CNC, Optical QA & AGV A* fleet',
    subtitleVi: 'Toàn bộ phân xưởng hàng không: KR-60, CNC, Cổng QA & đội xe AGV A*',
    position: [3.65, 5.05, 10.25],
    target: [-0.05, 1.08, 0.65],
    durationSec: 6.0,
    orbitArcRad: -0.12,
    linkedPhase: 'sign-off',
  },
] as const;

export interface GuidedTourState {
  active: boolean;
  stopIndex: number;
  stopElapsedSec: number;
  totalElapsedSec: number;
  cycleCount: number;
  fromPos: [number, number, number];
  fromLook: [number, number, number];
  pos: [number, number, number];
  look: [number, number, number];
}

function clampDt(rawDtSec: number): number {
  if (!Number.isFinite(rawDtSec) || rawDtSec <= 0) return 0;
  return rawDtSec > 0.05 ? 0.05 : rawDtSec;
}

/** Quintic C2-continuous smoothstep (zero acceleration jerks at endpoints). */
export function smootherStep01(t: number): number {
  const c = t <= 0 ? 0 : t >= 1 ? 1 : t;
  return c * c * c * (c * (c * 6 - 15) + 10);
}

export function getGuidedTourStopByIndex(index: number): GuidedTourStopSpec {
  const len = GUIDED_TOUR_STOPS.length;
  const safe = ((Math.trunc(index) % len) + len) % len;
  return GUIDED_TOUR_STOPS[safe];
}

export function createInitialGuidedTourState(active = false): GuidedTourState {
  const first = GUIDED_TOUR_STOPS[0];
  const hero = GUIDED_TOUR_STOPS[GUIDED_TOUR_STOPS.length - 1];
  const startPose = active ? hero : first;
  return {
    active,
    stopIndex: 0,
    stopElapsedSec: 0,
    totalElapsedSec: 0,
    cycleCount: 0,
    fromPos: [startPose.position[0], startPose.position[1], startPose.position[2]],
    fromLook: [startPose.target[0], startPose.target[1], startPose.target[2]],
    pos: [startPose.position[0], startPose.position[1], startPose.position[2]],
    look: [startPose.target[0], startPose.target[1], startPose.target[2]],
  };
}

export function toggleGuidedTour(
  state: GuidedTourState,
  options?: {
    forceActive?: boolean;
    currentPos?: Vec3Tuple;
    currentLook?: Vec3Tuple;
  },
): GuidedTourState {
  const nextActive =
    typeof options?.forceActive === 'boolean' ? options.forceActive : !state.active;
  const startPos: [number, number, number] = options?.currentPos
    ? [options.currentPos[0], options.currentPos[1], options.currentPos[2]]
    : [state.pos[0], state.pos[1], state.pos[2]];
  const startLook: [number, number, number] = options?.currentLook
    ? [options.currentLook[0], options.currentLook[1], options.currentLook[2]]
    : [state.look[0], state.look[1], state.look[2]];

  return {
    ...state,
    active: nextActive,
    stopIndex: nextActive ? 0 : state.stopIndex,
    stopElapsedSec: 0,
    fromPos: startPos,
    fromLook: startLook,
    pos: [startPos[0], startPos[1], startPos[2]],
    look: [startLook[0], startLook[1], startLook[2]],
  };
}

export function jumpToGuidedTourStop(
  state: GuidedTourState,
  stopId: GuidedTourStopId,
): GuidedTourState {
  const idx = GUIDED_TOUR_STOPS.findIndex((s) => s.id === stopId);
  if (idx < 0) return state;
  return {
    ...state,
    active: true,
    stopIndex: idx,
    stopElapsedSec: 0,
    fromPos: [state.pos[0], state.pos[1], state.pos[2]],
    fromLook: [state.look[0], state.look[1], state.look[2]],
    pos: [state.pos[0], state.pos[1], state.pos[2]],
    look: [state.look[0], state.look[1], state.look[2]],
  };
}

/**
 * Evaluates the smooth Steadicam pose for a given stop and dwell fraction (0..1)
 * directly into caller-provided mutable tuple `outPos` (zero GC allocations!).
 */
function writeStopOrbitPosition(
  stop: GuidedTourStopSpec,
  dwellFrac01: number,
  outPos: [number, number, number],
): void {
  const dx = stop.position[0] - stop.target[0];
  const dz = stop.position[2] - stop.target[2];
  const sweep = (smootherStep01(dwellFrac01) - 0.5) * stop.orbitArcRad;
  const cosA = Math.cos(sweep);
  const sinA = Math.sin(sweep);
  outPos[0] = stop.target[0] + dx * cosA - dz * sinA;
  outPos[1] = stop.position[1] + Math.sin(dwellFrac01 * Math.PI) * 0.08;
  outPos[2] = stop.target[2] + dx * sinA + dz * cosA;
}

const SCRATCH_TARGET_POS: [number, number, number] = [0, 0, 0];

/**
 * Zero-allocation in-place stepper for the 60 FPS requestAnimationFrame stage loop.
 */
export function stepGuidedTourInPlace(
  state: GuidedTourState,
  rawDtSec: number,
): { stopChanged: boolean; activeStop: GuidedTourStopSpec } {
  const dt = clampDt(rawDtSec);
  let activeStop = getGuidedTourStopByIndex(state.stopIndex);

  if (!state.active || dt === 0) {
    return { stopChanged: false, activeStop };
  }

  state.totalElapsedSec += dt;
  state.stopElapsedSec += dt;

  let stopChanged = false;
  if (state.stopElapsedSec >= activeStop.durationSec) {
    state.fromPos[0] = state.pos[0];
    state.fromPos[1] = state.pos[1];
    state.fromPos[2] = state.pos[2];
    state.fromLook[0] = state.look[0];
    state.fromLook[1] = state.look[1];
    state.fromLook[2] = state.look[2];

    const nextIndex = (state.stopIndex + 1) % GUIDED_TOUR_STOPS.length;
    if (nextIndex === 0) {
      state.cycleCount += 1;
    }
    state.stopIndex = nextIndex;
    state.stopElapsedSec = 0;
    activeStop = getGuidedTourStopByIndex(state.stopIndex);
    stopChanged = true;
  }

  const blendT = smootherStep01(state.stopElapsedSec / TOUR_TRANSITION_DURATION_SEC);
  const dwellFrac = Math.min(1, Math.max(0, state.stopElapsedSec / activeStop.durationSec));
  writeStopOrbitPosition(activeStop, dwellFrac, SCRATCH_TARGET_POS);

  state.pos[0] = state.fromPos[0] + (SCRATCH_TARGET_POS[0] - state.fromPos[0]) * blendT;
  state.pos[1] = state.fromPos[1] + (SCRATCH_TARGET_POS[1] - state.fromPos[1]) * blendT;
  state.pos[2] = state.fromPos[2] + (SCRATCH_TARGET_POS[2] - state.fromPos[2]) * blendT;

  state.look[0] = state.fromLook[0] + (activeStop.target[0] - state.fromLook[0]) * blendT;
  state.look[1] = state.fromLook[1] + (activeStop.target[1] - state.fromLook[1]) * blendT;
  state.look[2] = state.fromLook[2] + (activeStop.target[2] - state.fromLook[2]) * blendT;

  return { stopChanged, activeStop };
}

/** Pure immutable step wrapper for unit tests. */
export function stepGuidedTour(
  state: GuidedTourState,
  rawDtSec: number,
): { state: GuidedTourState; stopChanged: boolean; activeStop: GuidedTourStopSpec } {
  const next: GuidedTourState = {
    ...state,
    fromPos: [state.fromPos[0], state.fromPos[1], state.fromPos[2]],
    fromLook: [state.fromLook[0], state.fromLook[1], state.fromLook[2]],
    pos: [state.pos[0], state.pos[1], state.pos[2]],
    look: [state.look[0], state.look[1], state.look[2]],
  };
  const { stopChanged, activeStop } = stepGuidedTourInPlace(next, rawDtSec);
  return { state: next, stopChanged, activeStop };
}
