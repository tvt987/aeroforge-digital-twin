import { describe, expect, it } from 'vitest';
import {
  computeLivingActivityTelemetry,
  createInitialLivingActivityState,
  getLivingActivityPhaseSpec,
  getNextLivingActivityPhase,
  LIVING_ACTIVITY_PHASES,
  selectLivingActivityPhase,
  stepLivingActivityDirector,
  stepLivingActivityInPlace,
  toggleLivingActivityAutoCycle,
  type LivingActivityPhaseId,
} from '../livingActivityDirector';

describe('livingActivityDirector (Wave 18 Living World Choreography)', () => {
  it('defines 4 distinct bilingual choreography phases in deterministic order', () => {
    expect(LIVING_ACTIVITY_PHASES).toHaveLength(4);
    expect(LIVING_ACTIVITY_PHASES.map((p) => p.id)).toEqual([
      'pre-check',
      'machining',
      'laser-qc',
      'sign-off',
    ]);
    expect(LIVING_ACTIVITY_PHASES.map((p) => p.stepNumber)).toEqual([1, 2, 3, 4]);

    for (const phase of LIVING_ACTIVITY_PHASES) {
      expect(phase.labelEn.length).toBeGreaterThan(2);
      expect(phase.labelVi.length).toBeGreaterThan(2);
      expect(phase.actorCueEn.length).toBeGreaterThan(8);
      expect(phase.actorCueVi.length).toBeGreaterThan(8);
      expect(phase.durationSec).toBeGreaterThan(0);
      expect(phase.accentHex).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it('cycles next phase cleanly and wraps from sign-off back to pre-check', () => {
    expect(getNextLivingActivityPhase('pre-check')).toBe('machining');
    expect(getNextLivingActivityPhase('machining')).toBe('laser-qc');
    expect(getNextLivingActivityPhase('laser-qc')).toBe('sign-off');
    expect(getNextLivingActivityPhase('sign-off')).toBe('pre-check');
  });

  it('initializes deterministically in pre-check with auto-cycle disabled by default', () => {
    const init = createInitialLivingActivityState();
    const spec = getLivingActivityPhaseSpec('pre-check');
    expect(init.activePhase).toBe('pre-check');
    expect(init.previousPhase).toBe('pre-check');
    expect(init.autoCycle).toBe(false);
    expect(init.transitionProgress01).toBe(1);
    expect(init.spindleSpeedMultiplier).toBe(spec.targetSpindleBoost);
    expect(init.thermalHaloLevel).toBe(spec.thermalHaloIntensity);
    expect(init.laserScanLevel).toBe(spec.laserScanIntensity);
    expect(init.verifyRingLevel).toBe(0);
  });

  it('transitions cleanly on manual phase selection and disables auto-cycle by default', () => {
    let state = createInitialLivingActivityState('pre-check', true);
    state = selectLivingActivityPhase(state, 'laser-qc');

    expect(state.activePhase).toBe('laser-qc');
    expect(state.previousPhase).toBe('pre-check');
    expect(state.autoCycle).toBe(false);
    expect(state.phaseElapsedSec).toBe(0);
    expect(state.transitionProgress01).toBe(0);

    const beforeSignOff = state.signedOffBatches;
    state = selectLivingActivityPhase(state, 'sign-off');
    expect(state.activePhase).toBe('sign-off');
    expect(state.previousPhase).toBe('laser-qc');
    expect(state.signedOffBatches).toBe(beforeSignOff + 1);
  });

  it('toggles auto-cycle on/off and respects explicit forceValue', () => {
    const s0 = createInitialLivingActivityState('pre-check', false);
    const s1 = toggleLivingActivityAutoCycle(s0);
    expect(s1.autoCycle).toBe(true);
    const s2 = toggleLivingActivityAutoCycle(s1);
    expect(s2.autoCycle).toBe(false);
    const s3 = toggleLivingActivityAutoCycle(s2, true);
    expect(s3.autoCycle).toBe(true);
  });

  it('advances through all 4 phases and wraps cycleCount when autoCycle is enabled', () => {
    let state = createInitialLivingActivityState('pre-check', true);
    const visited: LivingActivityPhaseId[] = [state.activePhase];
    const initialCertified = state.signedOffBatches;

    // Step in clamped 0.05s increments across ~24 seconds (> 4 x 5.5s)
    for (let i = 0; i < 480; i += 1) {
      const res = stepLivingActivityDirector(state, 0.05);
      state = res.state;
      if (res.phaseChanged) {
        visited.push(state.activePhase);
      }
    }

    expect(visited).toEqual(['pre-check', 'machining', 'laser-qc', 'sign-off', 'pre-check']);
    expect(state.cycleCount).toBe(1);
    expect(state.signedOffBatches).toBe(initialCertified + 1);
  });

  it('smoothly damps thermal halo, laser scan, spindle boost, and verify rings toward active phase targets', () => {
    // Machining -> high spindle boost + thermal halo ~ 1
    let state = selectLivingActivityPhase(createInitialLivingActivityState(), 'machining');
    for (let i = 0; i < 60; i += 1) {
      state = stepLivingActivityDirector(state, 0.04).state;
    }
    expect(state.spindleSpeedMultiplier).toBeGreaterThan(2.9);
    expect(state.thermalHaloLevel).toBeGreaterThan(0.95);
    expect(state.laserScanLevel).toBeLessThan(0.05);
    expect(state.verifyRingLevel).toBeLessThan(0.05);

    // Laser QC -> active cyan laser scan fan + oscillating sweep
    state = selectLivingActivityPhase(state, 'laser-qc');
    const sweeps: number[] = [];
    for (let i = 0; i < 60; i += 1) {
      state = stepLivingActivityDirector(state, 0.04).state;
      sweeps.push(state.laserScanSweep01);
    }
    expect(state.laserScanLevel).toBeGreaterThan(0.95);
    expect(Math.max(...sweeps) - Math.min(...sweeps)).toBeGreaterThan(0.75);
    expect(state.laserDeviationUm).toBeGreaterThanOrEqual(1.8);
    expect(state.laserDeviationUm).toBeLessThanOrEqual(3.5);

    // Sign-Off -> emerald verification ring ~ 1, laser off
    state = selectLivingActivityPhase(state, 'sign-off');
    for (let i = 0; i < 60; i += 1) {
      state = stepLivingActivityDirector(state, 0.04).state;
    }
    expect(state.verifyRingLevel).toBeGreaterThan(0.95);
    expect(state.laserScanLevel).toBeLessThan(0.05);
    expect(state.thermalHaloLevel).toBeLessThan(0.05);
  });

  it('clamps non-finite, negative, and huge dt spikes safely without jumping phases', () => {
    const state = createInitialLivingActivityState('pre-check', true);
    expect(stepLivingActivityInPlace(state, -1.5).phaseChanged).toBe(false);
    expect(stepLivingActivityInPlace(state, Number.NaN).phaseChanged).toBe(false);
    expect(stepLivingActivityInPlace(state, 0).phaseChanged).toBe(false);
    expect(state.totalElapsedSec).toBe(0);

    // Huge 12s frame stall must clamp to 0.05s max!
    const res = stepLivingActivityInPlace(state, 12.0);
    expect(res.phaseChanged).toBe(false);
    expect(state.totalElapsedSec).toBeCloseTo(0.05, 6);
  });

  it('computes accurate telemetry summaries for every phase', () => {
    const pre = computeLivingActivityTelemetry(createInitialLivingActivityState('pre-check'));
    expect(pre.batchVerdict).toBe('OBSERVING');
    expect(pre.phaseCode).toBe('01');
    expect(pre.scanCoveragePct).toBe(0);

    const mach = computeLivingActivityTelemetry(createInitialLivingActivityState('machining'));
    expect(mach.batchVerdict).toBe('CUTTING');
    expect(mach.spindleBoostPct).toBe(320);

    let laserState = createInitialLivingActivityState('laser-qc');
    laserState = stepLivingActivityDirector(laserState, 0.05).state;
    const laser = computeLivingActivityTelemetry(laserState);
    expect(laser.batchVerdict).toBe('SCANNING');
    expect(laser.scanCoveragePct).toBeGreaterThan(30);

    const signOff = computeLivingActivityTelemetry(createInitialLivingActivityState('sign-off'));
    expect(signOff.batchVerdict).toBe('CERTIFIED');
    expect(signOff.scanCoveragePct).toBe(100);
    expect(signOff.certifiedBatches).toBeGreaterThanOrEqual(14);
  });
});
