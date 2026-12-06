// ============================================================================
// AEROFORGE WAVE 19C — OPT-IN PROCEDURAL WEB AUDIO SMART FACTORY FOLEY ENGINE
// Strictly muted by default (zero AudioContext created until explicit opt-in).
// Zero external audio asset files; pure Web Audio synthesis:
//  - Precision AC servo & 5-axis spindle harmonic hum (LPF-sculpted, subtle)
//  - Laser QC optical metrology inspection ping
//  - Emerald batch sign-off certification chime
// Auto-silenced cleanly on tvt:pause-bg-webgl, document.hidden, & simPaused.
// ============================================================================

import type { LivingActivityPhaseId } from './livingActivityDirector';

export interface MinimalAudioParam {
  value: number;
  setValueAtTime(value: number, startTime: number): unknown;
  linearRampToValueAtTime(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime(value: number, endTime: number): unknown;
  setTargetAtTime(target: number, startTime: number, timeConstant: number): unknown;
}

export interface MinimalAudioNode {
  connect(destination: MinimalAudioNode): unknown;
  disconnect(): void;
}

export interface MinimalGainNode extends MinimalAudioNode {
  readonly gain: MinimalAudioParam;
}

export interface MinimalOscillatorNode extends MinimalAudioNode {
  type: OscillatorType;
  readonly frequency: MinimalAudioParam;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface MinimalBiquadFilterNode extends MinimalAudioNode {
  type: BiquadFilterType;
  readonly frequency: MinimalAudioParam;
  readonly Q: MinimalAudioParam;
}

export interface MinimalAudioContext {
  readonly state: AudioContextState | string;
  readonly currentTime: number;
  readonly destination: MinimalAudioNode;
  createGain(): MinimalGainNode;
  createOscillator(): MinimalOscillatorNode;
  createBiquadFilter(): MinimalBiquadFilterNode;
  resume(): Promise<void> | void;
  suspend(): Promise<void> | void;
  close(): Promise<void> | void;
}

export type AudioContextFactory = () => MinimalAudioContext | null;

export interface FactoryAudioFoleyOptions {
  readonly audioContextFactory?: AudioContextFactory;
  readonly attachLifecycleListeners?: boolean;
}

export interface FactoryAudioFoleyState {
  readonly supported: boolean;
  readonly enabled: boolean;
  readonly silenced: boolean;
  readonly activePhase: LivingActivityPhaseId;
  readonly spindleBoost: number;
  readonly servoFrequencyHz: number;
  readonly pingCount: number;
  readonly chimeCount: number;
  readonly disposed: boolean;
}

const DEFAULT_BASE_SERVO_HZ = 108;

/**
 * Pure deterministic frequency mapper for the precision AC servo / spindle bed.
 * Clamps extreme multipliers safely so oscillator pitch stays calm & non-fatiguing.
 */
export function computeServoTargetFrequencyHz(
  phase: LivingActivityPhaseId,
  spindleBoost: number,
  cncCuttingActive: boolean,
): number {
  const safeBoost = Number.isFinite(spindleBoost)
    ? Math.min(3.5, Math.max(0.35, spindleBoost))
    : 1.0;

  let phaseOffset = 0;
  if (phase === 'machining') phaseOffset = 28;
  else if (phase === 'laser-qc') phaseOffset = 8;
  else if (phase === 'sign-off') phaseOffset = -10;

  const cuttingLift = cncCuttingActive ? 16 : 0;
  return Math.round((DEFAULT_BASE_SERVO_HZ + phaseOffset + cuttingLift + (safeBoost - 1) * 22) * 10) / 10;
}

export function isWebAudioSupported(customFactory?: AudioContextFactory): boolean {
  if (customFactory) return true;
  if (typeof window === 'undefined') return false;
  const w = window as unknown as {
    AudioContext?: unknown;
    webkitAudioContext?: unknown;
  };
  return typeof w.AudioContext === 'function' || typeof w.webkitAudioContext === 'function';
}

function createDefaultAudioContext(): MinimalAudioContext | null {
  if (typeof window === 'undefined') return null;
  const w = window as unknown as {
    AudioContext?: new () => MinimalAudioContext;
    webkitAudioContext?: new () => MinimalAudioContext;
  };
  const Ctor = w.AudioContext ?? w.webkitAudioContext;
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

export class FactoryAudioFoleyEngine {
  private readonly contextFactory: AudioContextFactory;
  private readonly attachLifecycle: boolean;
  private readonly supportedFlag: boolean;

  private ctx: MinimalAudioContext | null = null;
  private masterGain: MinimalGainNode | null = null;
  private bedGain: MinimalGainNode | null = null;
  private bedFilter: MinimalBiquadFilterNode | null = null;
  private servoOscA: MinimalOscillatorNode | null = null;
  private servoOscB: MinimalOscillatorNode | null = null;
  private harmonicOsc: MinimalOscillatorNode | null = null;

  private enabled = false;
  private externalPaused = false;
  private docHidden = false;
  private simPaused = false;
  private disposed = false;

  private activePhase: LivingActivityPhaseId = 'pre-check';
  private spindleBoost = 1.0;
  private cncCuttingActive = false;
  private servoFrequencyHz = DEFAULT_BASE_SERVO_HZ;
  private pingCount = 0;
  private chimeCount = 0;
  private lastLaserPingSec = -10;

  private readonly handleVisibilityChange = (): void => {
    if (typeof document === 'undefined') return;
    this.setDocumentHidden(document.hidden);
  };

  private readonly handleModalPause = (ev: Event): void => {
    const detail = (ev as CustomEvent<{ paused?: boolean } | boolean>).detail;
    const paused = typeof detail === 'boolean' ? detail : Boolean(detail && detail.paused);
    this.setExternalPaused(paused);
  };

  public constructor(options: FactoryAudioFoleyOptions = {}) {
    this.contextFactory = options.audioContextFactory ?? createDefaultAudioContext;
    this.attachLifecycle = options.attachLifecycleListeners ?? true;
    this.supportedFlag = isWebAudioSupported(options.audioContextFactory);

    if (this.attachLifecycle && typeof document !== 'undefined') {
      this.docHidden = document.hidden;
      document.addEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.attachLifecycle && typeof window !== 'undefined') {
      window.addEventListener('tvt:pause-bg-webgl', this.handleModalPause as EventListener);
    }
  }

  public get isSilenced(): boolean {
    return this.disposed || !this.enabled || this.externalPaused || this.docHidden || this.simPaused;
  }

  public getState(): FactoryAudioFoleyState {
    return {
      supported: this.supportedFlag,
      enabled: this.enabled,
      silenced: this.isSilenced,
      activePhase: this.activePhase,
      spindleBoost: this.spindleBoost,
      servoFrequencyHz: this.servoFrequencyHz,
      pingCount: this.pingCount,
      chimeCount: this.chimeCount,
      disposed: this.disposed,
    };
  }

  /**
   * Explicitly opts into or out of procedural factory audio (must be triggered by user gesture).
   * Returns whether sound is currently enabled.
   */
  public setEnabled(nextEnabled: boolean): boolean {
    if (this.disposed) return false;
    if (!nextEnabled) {
      this.enabled = false;
      this.applySilenceEnvelope();
      return false;
    }

    if (!this.supportedFlag) {
      this.enabled = false;
      return false;
    }

    if (!this.ensureAudioGraph()) {
      this.enabled = false;
      return false;
    }

    this.enabled = true;
    this.applySilenceEnvelope();
    this.syncServoBed();
    return true;
  }

  public toggle(): boolean {
    return this.setEnabled(!this.enabled);
  }

  public setExternalPaused(paused: boolean): void {
    this.externalPaused = paused;
    this.applySilenceEnvelope();
  }

  public setDocumentHidden(hidden: boolean): void {
    this.docHidden = hidden;
    this.applySilenceEnvelope();
  }

  public setSimPaused(paused: boolean): void {
    this.simPaused = paused;
    this.applySilenceEnvelope();
  }

  /**
   * Updates continuous servo bed pitch/timbre & fires phase-specific foley cues
   * cleanly when the Living World choreography phase transitions.
   */
  public updateTelemetry(
    phase: LivingActivityPhaseId,
    spindleBoost: number,
    cncCuttingActive: boolean,
    elapsedSec: number,
  ): void {
    if (this.disposed) return;

    const prevPhase = this.activePhase;
    this.activePhase = phase;
    this.spindleBoost = spindleBoost;
    this.cncCuttingActive = cncCuttingActive;
    this.servoFrequencyHz = computeServoTargetFrequencyHz(phase, spindleBoost, cncCuttingActive);

    if (this.isSilenced) {
      return;
    }

    this.syncServoBed();

    if (phase !== prevPhase) {
      if (phase === 'laser-qc') {
        this.lastLaserPingSec = elapsedSec;
        this.triggerLaserQcPing();
      } else if (phase === 'sign-off') {
        this.triggerEmeraldPassChime();
      } else if (phase === 'machining') {
        this.triggerMachiningSpoolCue();
      }
    } else if (phase === 'laser-qc' && elapsedSec - this.lastLaserPingSec >= 2.2) {
      this.lastLaserPingSec = elapsedSec;
      this.triggerLaserQcPing();
    }
  }

  /** Crisp high-Q cyan optical metrology inspection sweep ping. */
  public triggerLaserQcPing(): boolean {
    if (this.isSilenced || !this.ctx || !this.masterGain) return false;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(1680, now);
      osc.frequency.exponentialRampToValueAtTime(2360, now + 0.085);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.06, now + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);
      this.pingCount += 1;
      return true;
    } catch {
      return false;
    }
  }

  /** Warm aerospace quality-pass two-note harmonic emerald chime (E5 -> B5). */
  public triggerEmeraldPassChime(): boolean {
    if (this.isSilenced || !this.ctx || !this.masterGain) return false;
    try {
      const now = this.ctx.currentTime;
      const notes: ReadonlyArray<{ freq: number; delay: number; peak: number; dur: number }> = [
        { freq: 659.25, delay: 0.0, peak: 0.055, dur: 0.34 },
        { freq: 987.77, delay: 0.095, peak: 0.062, dur: 0.46 },
        { freq: 1318.5, delay: 0.12, peak: 0.024, dur: 0.38 },
      ];

      for (const n of notes) {
        const osc = this.ctx.createOscillator();
        const gain = this.ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(n.freq, now + n.delay);
        gain.gain.setValueAtTime(0.0001, now + n.delay);
        gain.gain.linearRampToValueAtTime(n.peak, now + n.delay + 0.012);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + n.delay + n.dur);

        osc.connect(gain);
        gain.connect(this.masterGain);
        osc.start(now + n.delay);
        osc.stop(now + n.delay + n.dur + 0.03);
      }

      this.chimeCount += 1;
      return true;
    } catch {
      return false;
    }
  }

  /** Subtle precision CNC spindle spool-up cue on Machining transition. */
  public triggerMachiningSpoolCue(): boolean {
    if (this.isSilenced || !this.ctx || !this.masterGain) return false;
    try {
      const now = this.ctx.currentTime;
      const osc = this.ctx.createOscillator();
      const gain = this.ctx.createGain();

      osc.type = 'sine';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(420, now + 0.18);

      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(0.032, now + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);

      osc.connect(gain);
      gain.connect(this.masterGain);
      osc.start(now);
      osc.stop(now + 0.24);
      return true;
    } catch {
      return false;
    }
  }

  private ensureAudioGraph(): boolean {
    if (this.ctx) return true;
    const created = this.contextFactory();
    if (!created) return false;

    try {
      const master = created.createGain();
      master.gain.setValueAtTime(0.0001, created.currentTime);
      master.connect(created.destination);

      const filter = created.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(460, created.currentTime);
      filter.Q.setValueAtTime(1.4, created.currentTime);

      const bed = created.createGain();
      bed.gain.setValueAtTime(0.024, created.currentTime);

      const oscA = created.createOscillator();
      oscA.type = 'sine';
      oscA.frequency.setValueAtTime(this.servoFrequencyHz, created.currentTime);

      const oscB = created.createOscillator();
      oscB.type = 'triangle';
      oscB.frequency.setValueAtTime(this.servoFrequencyHz * 2.004, created.currentTime);

      const oscC = created.createOscillator();
      oscC.type = 'sine';
      oscC.frequency.setValueAtTime(this.servoFrequencyHz * 3.0, created.currentTime);

      const oscBGain = created.createGain();
      oscBGain.gain.setValueAtTime(0.28, created.currentTime);
      const oscCGain = created.createGain();
      oscCGain.gain.setValueAtTime(0.11, created.currentTime);

      oscA.connect(filter);
      oscB.connect(oscBGain);
      oscBGain.connect(filter);
      oscC.connect(oscCGain);
      oscCGain.connect(filter);
      filter.connect(bed);
      bed.connect(master);

      oscA.start();
      oscB.start();
      oscC.start();

      this.ctx = created;
      this.masterGain = master;
      this.bedGain = bed;
      this.bedFilter = filter;
      this.servoOscA = oscA;
      this.servoOscB = oscB;
      this.harmonicOsc = oscC;
      return true;
    } catch {
      return false;
    }
  }

  private syncServoBed(): void {
    if (!this.ctx || !this.servoOscA || !this.servoOscB || !this.harmonicOsc || !this.bedFilter || !this.bedGain) {
      return;
    }
    const now = this.ctx.currentTime;
    const freq = this.servoFrequencyHz;
    this.servoOscA.frequency.setTargetAtTime(freq, now, 0.14);
    this.servoOscB.frequency.setTargetAtTime(freq * 2.004, now, 0.14);
    this.harmonicOsc.frequency.setTargetAtTime(freq * 3.0, now, 0.14);

    const cutoffHz = this.activePhase === 'machining' || this.cncCuttingActive ? 740 : 440;
    const targetBedGain = this.activePhase === 'machining' ? 0.036 : 0.022;
    this.bedFilter.frequency.setTargetAtTime(cutoffHz, now, 0.18);
    this.bedGain.gain.setTargetAtTime(targetBedGain, now, 0.16);
  }

  private applySilenceEnvelope(): void {
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    if (this.isSilenced) {
      this.masterGain.gain.setTargetAtTime(0.0001, now, 0.03);
      try {
        if (this.ctx.state === 'running') {
          void this.ctx.suspend();
        }
      } catch {
        // Ignore suspend errors on restricted contexts
      }
    } else {
      try {
        if (this.ctx.state === 'suspended') {
          void this.ctx.resume();
        }
      } catch {
        // Ignore resume errors on restricted contexts
      }
      this.masterGain.gain.setTargetAtTime(0.85, now, 0.06);
    }
  }

  public dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.enabled = false;

    if (this.attachLifecycle && typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.handleVisibilityChange);
    }
    if (this.attachLifecycle && typeof window !== 'undefined') {
      window.removeEventListener('tvt:pause-bg-webgl', this.handleModalPause as EventListener);
    }

    const oscs = [this.servoOscA, this.servoOscB, this.harmonicOsc];
    for (const osc of oscs) {
      if (!osc) continue;
      try {
        osc.stop();
      } catch {
        // Ignore double-stop
      }
      try {
        osc.disconnect();
      } catch {
        // Ignore disconnect error
      }
    }

    try {
      this.bedFilter?.disconnect();
      this.bedGain?.disconnect();
      this.masterGain?.disconnect();
    } catch {
      // Ignore disconnect errors
    }

    try {
      void this.ctx?.close();
    } catch {
      // Ignore close error
    }

    this.servoOscA = null;
    this.servoOscB = null;
    this.harmonicOsc = null;
    this.bedFilter = null;
    this.bedGain = null;
    this.masterGain = null;
    this.ctx = null;
  }
}

export function createFactoryAudioFoley(
  options?: FactoryAudioFoleyOptions,
): FactoryAudioFoleyEngine {
  return new FactoryAudioFoleyEngine(options);
}
