import { describe, expect, it, vi } from 'vitest';
import {
  computeServoTargetFrequencyHz,
  createFactoryAudioFoley,
  isWebAudioSupported,
  type MinimalAudioContext,
  type MinimalAudioParam,
  type MinimalBiquadFilterNode,
  type MinimalGainNode,
  type MinimalOscillatorNode,
} from '../factoryAudioFoley';

function createMockAudioContext() {
  const makeParam = (): MinimalAudioParam => ({
    value: 0,
    setValueAtTime: vi.fn(),
    linearRampToValueAtTime: vi.fn(),
    exponentialRampToValueAtTime: vi.fn(),
    setTargetAtTime: vi.fn(),
  });

  const oscillators: Array<MinimalOscillatorNode & { start: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }> = [];
  const gains: MinimalGainNode[] = [];
  const filters: MinimalBiquadFilterNode[] = [];

  let state: 'running' | 'suspended' | 'closed' = 'running';
  const resume = vi.fn(() => {
    state = 'running';
    return Promise.resolve();
  });
  const suspend = vi.fn(() => {
    state = 'suspended';
    return Promise.resolve();
  });
  const close = vi.fn(() => {
    state = 'closed';
    return Promise.resolve();
  });

  const ctx: MinimalAudioContext = {
    get state() {
      return state;
    },
    currentTime: 1.0,
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    createGain: vi.fn(() => {
      const node: MinimalGainNode = {
        gain: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gains.push(node);
      return node;
    }),
    createOscillator: vi.fn(() => {
      const node = {
        type: 'sine' as OscillatorType,
        frequency: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(node);
      return node;
    }),
    createBiquadFilter: vi.fn(() => {
      const node: MinimalBiquadFilterNode = {
        type: 'lowpass',
        frequency: makeParam(),
        Q: makeParam(),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      filters.push(node);
      return node;
    }),
    resume,
    suspend,
    close,
  };

  return { ctx, oscillators, gains, filters, resume, suspend, close };
}

describe('factoryAudioFoley (Wave 19C Procedural Web Audio Smart Factory Foley)', () => {
  it('starts strictly muted by default and never instantiates AudioContext until user opts in', () => {
    const factorySpy = vi.fn(() => createMockAudioContext().ctx);
    const engine = createFactoryAudioFoley({
      audioContextFactory: factorySpy,
      attachLifecycleListeners: false,
    });

    const st = engine.getState();
    expect(st.enabled).toBe(false);
    expect(st.silenced).toBe(true);
    expect(factorySpy).not.toHaveBeenCalled();

    // Telemetry updates while muted must remain silent and lazy
    engine.updateTelemetry('laser-qc', 1.0, false, 2.0);
    engine.updateTelemetry('sign-off', 0.5, false, 4.0);
    expect(factorySpy).not.toHaveBeenCalled();
    expect(engine.getState().pingCount).toBe(0);
    expect(engine.getState().chimeCount).toBe(0);

    engine.dispose();
  });

  it('degrades gracefully without throwing when Web Audio API is unavailable (Node/SSR fallback)', () => {
    expect(isWebAudioSupported()).toBe(false);

    const engine = createFactoryAudioFoley({
      audioContextFactory: () => null,
      attachLifecycleListeners: false,
    });

    expect(engine.toggle()).toBe(false);
    expect(engine.setEnabled(true)).toBe(false);
    expect(engine.triggerLaserQcPing()).toBe(false);
    expect(engine.triggerEmeraldPassChime()).toBe(false);
    expect(engine.triggerMachiningSpoolCue()).toBe(false);
    expect(() => engine.updateTelemetry('machining', 3.2, true, 5.0)).not.toThrow();
    expect(() => engine.dispose()).not.toThrow();
    expect(engine.getState().disposed).toBe(true);
  });

  it('computes calm, clamped servo frequencies across all choreography phases', () => {
    const pre = computeServoTargetFrequencyHz('pre-check', 1.0, false);
    const mach = computeServoTargetFrequencyHz('machining', 3.2, true);
    const qc = computeServoTargetFrequencyHz('laser-qc', 0.65, false);
    const signOff = computeServoTargetFrequencyHz('sign-off', 0.45, false);

    expect(mach).toBeGreaterThan(pre);
    expect(pre).toBeGreaterThan(signOff);
    expect(qc).toBeGreaterThan(signOff);

    // Non-finite or absurd values clamp safely
    const clampedHigh = computeServoTargetFrequencyHz('machining', 999, true);
    const clampedNan = computeServoTargetFrequencyHz('pre-check', Number.NaN, false);
    expect(clampedHigh).toBeLessThan(260);
    expect(Number.isFinite(clampedNan)).toBe(true);
  });

  it('synthesizes servo bed, laser QC ping, and emerald pass chime when opted in, and auto-silences cleanly', () => {
    const mock = createMockAudioContext();
    const engine = createFactoryAudioFoley({
      audioContextFactory: () => mock.ctx,
      attachLifecycleListeners: false,
    });

    expect(engine.toggle()).toBe(true);
    expect(engine.getState().enabled).toBe(true);
    expect(engine.getState().silenced).toBe(false);
    // 3 persistent oscillators for servo bed (fundamental + 2nd + 3rd harmonic)
    expect(mock.oscillators.length).toBe(3);

    // Transition to Machining -> fires spool cue
    engine.updateTelemetry('machining', 3.2, true, 1.0);
    expect(mock.oscillators.length).toBe(4);

    // Transition to Laser QC -> fires Laser QC ping
    engine.updateTelemetry('laser-qc', 0.65, false, 2.5);
    expect(engine.getState().pingCount).toBe(1);

    // Periodic sweep ping after >= 2.2s in Laser QC
    engine.updateTelemetry('laser-qc', 0.65, false, 5.0);
    expect(engine.getState().pingCount).toBe(2);

    // Transition to Sign-Off -> fires 3-voice Emerald Pass chime
    engine.updateTelemetry('sign-off', 0.45, false, 6.0);
    expect(engine.getState().chimeCount).toBe(1);

    // Auto-silence on tvt:pause-bg-webgl / Docs open
    engine.setExternalPaused(true);
    expect(engine.getState().silenced).toBe(true);
    expect(mock.suspend).toHaveBeenCalled();
    expect(engine.triggerLaserQcPing()).toBe(false);

    // Resume when Docs close, then silence on document.hidden
    engine.setExternalPaused(false);
    expect(engine.getState().silenced).toBe(false);
    expect(mock.resume).toHaveBeenCalled();

    engine.setDocumentHidden(true);
    expect(engine.getState().silenced).toBe(true);
    engine.setDocumentHidden(false);
    expect(engine.getState().silenced).toBe(false);

    // Clean disposal stops bed oscillators and closes AudioContext
    engine.dispose();
    expect(engine.getState().disposed).toBe(true);
    expect(engine.getState().silenced).toBe(true);
    expect(mock.close).toHaveBeenCalledTimes(1);
    expect(mock.oscillators[0].stop).toHaveBeenCalled();
  });
});
