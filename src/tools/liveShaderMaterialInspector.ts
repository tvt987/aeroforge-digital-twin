/**
 * TVT Wave 13 — Live Shader & Material Studio Inspector (< 5 kB gz)
 * Zero-dep 3D inspector: exposure, spherical sun azimuth/elevation, PBR roughness/metalness
 * overrides w/ exact shared-material snapshot/restore (zero shader recompiles!), wireframe/normals
 * debug modes, and a zero-alloc 60-sample sparkline (Rules 3/9/10/11/12/14).
 */

export type InspectorDebugMode = 'shaded' | 'wireframe' | 'normals';
export interface RendererLike { toneMappingExposure?: number; info?: { render?: { calls?: number; triangles?: number } }; }
export interface Vec3Like { x?: number; y?: number; z?: number; set(x: number, y: number, z: number): unknown; }
export interface DirectionalLightLike { position: Vec3Like; intensity?: number; }
export interface MaterialLike { roughness?: number; metalness?: number; wireframe?: boolean; dispose?: () => void; }
export interface MeshLike { isMesh?: boolean; material?: MaterialLike | MaterialLike[] | null; }
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export interface SceneLike { overrideMaterial?: unknown; traverse(cb: (obj: any) => void): void; }

export interface InspectorState {
  exposure: number;
  sunAzimuthDeg: number;
  sunElevationDeg: number;
  roughnessOverride: number | null;
  metalnessOverride: number | null;
  debugMode: InspectorDebugMode;
}

export interface FrameTelemetrySnapshot {
  fpsClamped: number;
  cpuMs: number;
  drawCalls: number;
  triangles: number;
  sampleCount: number;
  maxCpuMs: number;
}

export interface InspectorOptions {
  scene: SceneLike;
  renderer?: RendererLike | null;
  sunLight?: DirectionalLightLike | null;
  sunDistance?: number;
  domUpdateStride?: number;
  hudOffsetBottomPx?: number;
  createNormalsMaterial?: () => unknown;
}

interface MaterialSnapshot { roughness?: number; metalness?: number; wireframe?: boolean; }

const RING_SIZE = 60;
const DEG2RAD = Math.PI / 180;

const clampFinite = (v: unknown, fb: number, lo: number, hi: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? (v < lo ? lo : v > hi ? hi : v) : fb;

const clampNonNegInt = (v: unknown, fb = 0): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.trunc(v) : fb;

export class LiveShaderMaterialInspector {
  private readonly scene: SceneLike;
  private readonly renderer: RendererLike | null;
  private readonly sunLight: DirectionalLightLike | null;
  private readonly sunDistance: number;
  private readonly domUpdateStride: number;
  private readonly hudOffsetBottomPx: number;
  private readonly createNormalsMaterial: () => unknown;
  private readonly initialExposure: number;
  private readonly initialSunAzimuthDeg: number;
  private readonly initialSunElevationDeg: number;
  private readonly initialSunPos: [number, number, number] | null;
  private readonly initialOverrideMaterial: unknown;
  private readonly materialSnapshots = new Map<MaterialLike, MaterialSnapshot>();

  private normalsMaterial: unknown = null;
  private state: InspectorState;
  private dirty = false;
  private disposed = false;

  private readonly frameMsRing = new Float32Array(RING_SIZE);
  private ringHead = 0;
  private ringCount = 0;
  private frameCounter = 0;
  private readonly lastTelemetry: FrameTelemetrySnapshot = {
    fpsClamped: 0, cpuMs: 0, drawCalls: 0, triangles: 0, sampleCount: 0, maxCpuMs: 0,
  };

  private hudRoot: HTMLElement | null = null;
  private statsEl: HTMLElement | null = null;
  private sparklineEl: SVGPolylineElement | null = null;
  private modeBtnEl: HTMLButtonElement | null = null;
  private readonly sliderSyncers: Array<() => void> = [];
  private readonly detachHandlers: Array<() => void> = [];

  constructor(opts: InspectorOptions) {
    this.scene = opts.scene;
    this.renderer = opts.renderer ?? null;
    this.sunLight = opts.sunLight ?? null;
    this.domUpdateStride = Math.max(1, clampNonNegInt(opts.domUpdateStride, 4));
    this.hudOffsetBottomPx = clampFinite(opts.hudOffsetBottomPx, 48, 8, 240);
    this.createNormalsMaterial = opts.createNormalsMaterial ?? (() => ({ isMeshNormalMaterial: true, wireframe: false }));
    this.initialExposure = clampFinite(this.renderer?.toneMappingExposure, 1.0, 0.2, 3.0);
    this.initialOverrideMaterial = this.scene.overrideMaterial ?? null;

    let initAz = 45, initEl = 42, dist = clampFinite(opts.sunDistance, 20, 2, 500);
    if (this.sunLight) {
      const lx = clampFinite(this.sunLight.position.x, 10, -1e4, 1e4);
      const ly = clampFinite(this.sunLight.position.y, 14, -1e4, 1e4);
      const lz = clampFinite(this.sunLight.position.z, 10, -1e4, 1e4);
      this.initialSunPos = [lx, ly, lz];
      const mag = Math.hypot(lx, ly, lz);
      if (mag > 0.1) {
        dist = clampFinite(opts.sunDistance, mag, 2, 500);
        initEl = clampFinite(Math.asin(Math.max(-1, Math.min(1, ly / mag))) / DEG2RAD, 42, 5, 85);
        initAz = ((Math.atan2(lz, lx) / DEG2RAD) % 360 + 360) % 360;
      }
    } else {
      this.initialSunPos = null;
    }
    this.sunDistance = dist;
    this.initialSunAzimuthDeg = initAz;
    this.initialSunElevationDeg = initEl;
    this.state = {
      exposure: this.initialExposure, sunAzimuthDeg: initAz, sunElevationDeg: initEl,
      roughnessOverride: null, metalnessOverride: null, debugMode: 'shaded',
    };
  }

  get isDisposed(): boolean { return this.disposed; }
  get isDirty(): boolean { return this.dirty; }
  getState(): Readonly<InspectorState> { return { ...this.state }; }
  getTelemetry(): Readonly<FrameTelemetrySnapshot> { return { ...this.lastTelemetry }; }
  getSnapshottedMaterialCount(): number { return this.materialSnapshots.size; }

  setExposure(exposure: number): void {
    if (this.disposed) return;
    const next = clampFinite(exposure, this.state.exposure, 0.2, 3.0);
    if (next !== this.state.exposure) { this.state.exposure = next; this.dirty = true; }
  }

  setSunAngles(azimuthDeg: number, elevationDeg: number): void {
    if (this.disposed) return;
    const az = ((clampFinite(azimuthDeg, this.state.sunAzimuthDeg, -36000, 36000) % 360) + 360) % 360;
    const el = clampFinite(elevationDeg, this.state.sunElevationDeg, 5, 85);
    if (az !== this.state.sunAzimuthDeg || el !== this.state.sunElevationDeg) {
      this.state.sunAzimuthDeg = az; this.state.sunElevationDeg = el; this.dirty = true;
    }
  }

  setPbrOverrides(roughness: number | null, metalness: number | null): void {
    if (this.disposed) return;
    const r =
      roughness === null
        ? null
        : typeof roughness === 'number' && Number.isFinite(roughness)
          ? clampFinite(roughness, 0.5, 0.02, 1.0)
          : this.state.roughnessOverride;
    const m =
      metalness === null
        ? null
        : typeof metalness === 'number' && Number.isFinite(metalness)
          ? clampFinite(metalness, 0.0, 0.0, 1.0)
          : this.state.metalnessOverride;
    if (r !== this.state.roughnessOverride || m !== this.state.metalnessOverride) {
      this.state.roughnessOverride = r; this.state.metalnessOverride = m; this.dirty = true;
    }
  }

  setDebugMode(mode: InspectorDebugMode): void {
    if (this.disposed || (mode !== 'shaded' && mode !== 'wireframe' && mode !== 'normals')) return;
    if (mode !== this.state.debugMode) { this.state.debugMode = mode; this.dirty = true; }
  }

  apply(): boolean {
    if (this.disposed || !this.dirty) return false;
    this.dirty = false;
    if (this.renderer && 'toneMappingExposure' in this.renderer) this.renderer.toneMappingExposure = this.state.exposure;
    if (this.sunLight) {
      const az = this.state.sunAzimuthDeg * DEG2RAD, el = this.state.sunElevationDeg * DEG2RAD, c = Math.cos(el);
      this.sunLight.position.set(this.sunDistance * c * Math.cos(az), this.sunDistance * Math.sin(el), this.sunDistance * c * Math.sin(az));
    }
    this.scene.overrideMaterial =
      this.state.debugMode === 'normals'
        ? (this.normalsMaterial ?? (this.normalsMaterial = this.createNormalsMaterial()))
        : this.initialOverrideMaterial;

    const rOv = this.state.roughnessOverride, mOv = this.state.metalnessOverride, forceWire = this.state.debugMode === 'wireframe';
    this.scene.traverse((obj) => {
      if (!obj || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (let i = 0; i < mats.length; i++) {
        const mat = mats[i];
        if (!mat || typeof mat !== 'object') continue;
        let snap = this.materialSnapshots.get(mat);
        if (!snap) {
          snap = {
            roughness: typeof mat.roughness === 'number' && Number.isFinite(mat.roughness) ? mat.roughness : undefined,
            metalness: typeof mat.metalness === 'number' && Number.isFinite(mat.metalness) ? mat.metalness : undefined,
            wireframe: typeof mat.wireframe === 'boolean' ? mat.wireframe : undefined,
          };
          this.materialSnapshots.set(mat, snap);
        }
        if (snap.roughness !== undefined) mat.roughness = rOv !== null ? rOv : snap.roughness;
        if (snap.metalness !== undefined) mat.metalness = mOv !== null ? mOv : snap.metalness;
        if (snap.wireframe !== undefined) mat.wireframe = forceWire ? true : snap.wireframe;
      }
    });
    return true;
  }

  reset(): void {
    if (this.disposed) return;
    if (this.renderer && 'toneMappingExposure' in this.renderer) this.renderer.toneMappingExposure = this.initialExposure;
    if (this.sunLight && this.initialSunPos) this.sunLight.position.set(this.initialSunPos[0], this.initialSunPos[1], this.initialSunPos[2]);
    this.scene.overrideMaterial = this.initialOverrideMaterial;
    for (const [mat, snap] of this.materialSnapshots) {
      if (snap.roughness !== undefined) mat.roughness = snap.roughness;
      if (snap.metalness !== undefined) mat.metalness = snap.metalness;
      if (snap.wireframe !== undefined) mat.wireframe = snap.wireframe;
    }
    this.state.exposure = this.initialExposure;
    this.state.sunAzimuthDeg = this.initialSunAzimuthDeg;
    this.state.sunElevationDeg = this.initialSunElevationDeg;
    this.state.roughnessOverride = null;
    this.state.metalnessOverride = null;
    this.state.debugMode = 'shaded';
    this.dirty = false;
    if (this.modeBtnEl) this.modeBtnEl.textContent = 'Mode: shaded';
    for (let i = 0; i < this.sliderSyncers.length; i++) this.sliderSyncers[i]();
  }

  recordFrame(cpuWorkMs: number, drawCalls?: number, triangles?: number): Readonly<FrameTelemetrySnapshot> {
    if (this.disposed) return this.lastTelemetry;
    const ms = typeof cpuWorkMs === 'number' && Number.isFinite(cpuWorkMs) && cpuWorkMs >= 0 ? Math.max(0.4, Math.min(1000, cpuWorkMs)) : 16.67;
    const fpsClamped = Math.min(60, Math.max(1, Math.floor(1000 / ms)));
    const calls = clampNonNegInt(drawCalls ?? this.renderer?.info?.render?.calls, 0);
    const tris = clampNonNegInt(triangles ?? this.renderer?.info?.render?.triangles, 0);

    this.frameMsRing[this.ringHead] = ms;
    this.ringHead = (this.ringHead + 1) % RING_SIZE;
    if (this.ringCount < RING_SIZE) this.ringCount++;

    let maxMs = 0;
    for (let i = 0; i < this.ringCount; i++) if (this.frameMsRing[i] > maxMs) maxMs = this.frameMsRing[i];

    this.lastTelemetry.fpsClamped = fpsClamped;
    this.lastTelemetry.cpuMs = ms;
    this.lastTelemetry.drawCalls = calls;
    this.lastTelemetry.triangles = tris;
    this.lastTelemetry.sampleCount = this.ringCount;
    this.lastTelemetry.maxCpuMs = maxMs;

    if (this.hudRoot && ++this.frameCounter % this.domUpdateStride === 0) {
      if (this.statsEl) this.statsEl.textContent = `DC ${calls} | Tri ${tris.toLocaleString()} | ${ms.toFixed(1)}ms`;
      if (this.sparklineEl) this.sparklineEl.setAttribute('points', this.buildSparklinePoints(180, 32));
    }
    return this.lastTelemetry;
  }

  buildSparklinePoints(width = 180, height = 32): string {
    const w = clampFinite(width, 180, 20, 1200), h = clampFinite(height, 32, 10, 400), n = this.ringCount;
    if (n === 0) return '';
    const start = (this.ringHead - n + RING_SIZE) % RING_SIZE, denom = Math.max(1, n - 1);
    const parts: string[] = new Array(n);
    for (let i = 0; i < n; i++) {
      const ms = this.frameMsRing[(start + i) % RING_SIZE];
      parts[i] = `${((i / denom) * w).toFixed(1)},${(h - Math.min(1, ms / 33.33) * (h - 2) - 1).toFixed(1)}`;
    }
    return parts.join(' ');
  }

  mountHud(container: HTMLElement): HTMLElement | null {
    if (this.disposed || typeof document === 'undefined' || !container) return null;
    this.unmountHud();
    const root = document.createElement('aside');
    root.setAttribute('data-tvt-inspector', 'true');
    Object.assign(root.style, {
      position: 'absolute', right: '12px', bottom: `${this.hudOffsetBottomPx}px`, zIndex: '40', width: '228px', padding: '10px',
      borderRadius: '8px', backgroundColor: 'rgba(11,18,32,0.95)', border: '1px solid rgba(148,163,184,0.3)',
      color: '#e2e8f0', fontFamily: 'ui-monospace,monospace', fontSize: '11px',
    });
    const stats = document.createElement('div');
    stats.textContent = 'DC 0 | Tri 0 | 1.4ms';
    root.appendChild(stats);

    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    svg.setAttribute('width', '180'); svg.setAttribute('height', '32'); svg.setAttribute('viewBox', '0 0 180 32');
    const poly = document.createElementNS(ns, 'polyline');
    poly.setAttribute('fill', 'none'); poly.setAttribute('stroke', '#38bdf8'); poly.setAttribute('stroke-width', '1.5');
    svg.appendChild(poly); root.appendChild(svg);

    const addSlider = (lbl: string, min: number, max: number, step: number, getV: () => number, setV: (v: number) => void) => {
      const row = document.createElement('label'); row.style.display = 'block';
      const cap = document.createElement('span');
      const inp = document.createElement('input');
      inp.type = 'range'; inp.min = String(min); inp.max = String(max); inp.step = String(step); inp.style.width = '100%';
      const sync = () => { const v = getV(); inp.value = String(v); cap.textContent = `${lbl}: ${v.toFixed(step < 1 ? 2 : 0)}`; };
      sync();
      const onIn = () => { setV(Number(inp.value)); this.apply(); sync(); };
      inp.addEventListener('input', onIn);
      this.detachHandlers.push(() => inp.removeEventListener('input', onIn));
      this.sliderSyncers.push(sync);
      row.appendChild(cap); row.appendChild(inp); root.appendChild(row);
    };
    addSlider('Exp', 0.2, 3, 0.05, () => this.state.exposure, (v) => this.setExposure(v));
    addSlider('SunAz', 0, 360, 1, () => this.state.sunAzimuthDeg, (v) => this.setSunAngles(v, this.state.sunElevationDeg));
    addSlider('Rough', 0.02, 1, 0.02, () => this.state.roughnessOverride ?? 0.5, (v) => this.setPbrOverrides(v, this.state.metalnessOverride));
    addSlider('Metal', 0, 1, 0.02, () => this.state.metalnessOverride ?? 0, (v) => this.setPbrOverrides(this.state.roughnessOverride, v));

    const bar = document.createElement('div'); bar.style.display = 'flex'; bar.style.gap = '6px'; bar.style.marginTop = '4px';
    const mkBtn = (txt: string, fn: () => void) => {
      const b = document.createElement('button'); b.type = 'button'; b.textContent = txt;
      Object.assign(b.style, { padding: '3px 7px', backgroundColor: '#1e293b', color: '#f8fafc', border: '1px solid #475569', borderRadius: '4px', cursor: 'pointer' });
      b.addEventListener('click', fn); this.detachHandlers.push(() => b.removeEventListener('click', fn)); bar.appendChild(b); return b;
    };
    const modeBtn = mkBtn(`Mode: ${this.state.debugMode}`, () => {
      const order: InspectorDebugMode[] = ['shaded', 'wireframe', 'normals'];
      const next = order[(order.indexOf(this.state.debugMode) + 1) % order.length];
      this.setDebugMode(next); this.apply(); modeBtn.textContent = `Mode: ${next}`;
    });
    mkBtn('Reset', () => this.reset());
    root.appendChild(bar); container.appendChild(root);
    this.hudRoot = root; this.statsEl = stats; this.sparklineEl = poly; this.modeBtnEl = modeBtn;
    return root;
  }

  unmountHud(): void {
    for (let i = 0; i < this.detachHandlers.length; i++) this.detachHandlers[i]();
    this.detachHandlers.length = 0; this.sliderSyncers.length = 0;
    if (this.hudRoot && this.hudRoot.parentNode) this.hudRoot.parentNode.removeChild(this.hudRoot);
    this.hudRoot = null; this.statsEl = null; this.sparklineEl = null; this.modeBtnEl = null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.reset();
    this.unmountHud();
    this.materialSnapshots.clear();
    const nm = this.normalsMaterial as { dispose?: () => void } | null;
    if (nm && typeof nm.dispose === 'function') nm.dispose();
    this.normalsMaterial = null;
    this.disposed = true;
  }
}
