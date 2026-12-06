import * as THREE from 'three';
import type { DisposableRegistry } from '../graphics';
import { FACTORY_LAYOUT } from '../engines/factoryLiveSimulation';
import {
  getLivingActivityPhaseSpec,
  type LivingActivityDirectorState,
} from '../engines/livingActivityDirector';
import { normalizeBoxUvs, type AeroForgeMaterialKit } from './aeroforgeSceneBuilders';

// ============================================================================
// AEROFORGE WAVE 18 — LIVING WORLD & INTERACTIVE ACTORS BUILDER
// ZERO PointLights (Hemisphere + Directional + Emissive/Additive Glows Only!)
// Builds:
//  1. Lead Aerospace Quality Engineer (Seated Observer) at Illuminated Glass
//     Observation & Telemetry Console Desk facing the CNC/KR-60 cell
//  2. Robotics Calibration Technician (Standing/Moving) beside Aerospace
//     Turbine Metrology Bay with active Cyan Laser Metrology Scanner
//  3. Dynamic Test-Cell Effects (CNC thermal plume rings, cyan laser sweep
//     fan & scan halo, emerald batch sign-off verification rings)
// ============================================================================

export interface LivingFactoryActorsRig {
  readonly root: THREE.Group;
  update(
    director: LivingActivityDirectorState,
    elapsed: number,
    dt: number,
    isThermal: boolean,
    cutawayActive: boolean,
  ): void;
}

interface HumanHeadOptions {
  skinHex: number;
  hairHex: number;
  hasHeadset: boolean;
  hasSafetyGlasses: boolean;
  glassTintHex: number;
}

/**
 * Builds a high-craft sculpted 3D human head facing +Z with:
 * - Back-tilted hair crown (thetaLength <= 0.46*PI, rotX = -0.58, z = -0.044)
 *   so 100% of forehead, arched eyebrows, 3D eyes, nose & warm smile stay open!
 * - Distinct 3D sclera + dark iris + bright white catchlights
 * - Translucent aerospace safety glasses & optional comms headset with boom mic
 */
function buildSculptedHumanHead(
  opts: HumanHeadOptions,
  mats: AeroForgeMaterialKit,
  registry: DisposableRegistry,
): { headGroup: THREE.Group; headsetLedMat: THREE.MeshBasicMaterial | null } {
  const headGroup = new THREE.Group();

  const skinMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: opts.skinHex,
      emissive: 0x341a0d,
      emissiveIntensity: 0.16,
      roughness: 0.52,
      metalness: 0.02,
    }),
  );

  const hairMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: opts.hairHex,
      roughness: 0.62,
      metalness: 0.08,
    }),
  );

  const scleraMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xffffff,
      emissive: 0x4b5563,
      emissiveIntensity: 0.28,
      roughness: 0.25,
      metalness: 0.0,
    }),
  );

  const irisMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x151b28,
      roughness: 0.18,
      metalness: 0.1,
    }),
  );

  const catchlightMat = registry.track(new THREE.MeshBasicMaterial({ color: 0xffffff }));
  const browMat = registry.track(
    new THREE.MeshStandardMaterial({ color: 0x221a15, roughness: 0.7, metalness: 0.0 }),
  );
  const mouthMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xb6423d,
      emissive: 0x350e0c,
      emissiveIntensity: 0.16,
      roughness: 0.42,
    }),
  );
  const cheekMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xf19c86,
      roughness: 0.65,
      metalness: 0.0,
    }),
  );

  // Sculpted head cranium
  const cranium = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.118, 22, 18)),
    skinMat,
  );
  cranium.scale.set(0.94, 1.07, 0.98);
  cranium.castShadow = true;
  headGroup.add(cranium);

  // Warm neck cylinder grounding head smoothly into collar
  const neck = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.044, 0.052, 0.085, 14)),
    skinMat,
  );
  neck.position.set(0, -0.128, -0.008);
  headGroup.add(neck);

  // Back-tilted hair crown cap (strictly behind forehead — NEVER covers face!)
  const hairCap = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.123, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.46)),
    hairMat,
  );
  hairCap.scale.set(0.97, 1.04, 1.02);
  hairCap.rotation.x = -0.58;
  hairCap.position.set(0, 0.024, -0.044);
  hairCap.castShadow = true;
  headGroup.add(hairCap);

  // Back/nape hair volume strictly behind z = -0.052
  const hairBack = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.114, 16, 12)),
    hairMat,
  );
  hairBack.scale.set(0.95, 0.88, 0.68);
  hairBack.position.set(0, -0.006, -0.056);
  headGroup.add(hairBack);

  // Side temple accents strictly behind z = +0.006
  const templeGeo = registry.track(new THREE.BoxGeometry(0.022, 0.068, 0.055));
  for (const sx of [-1, 1]) {
    const temple = new THREE.Mesh(templeGeo, hairMat);
    temple.position.set(sx * 0.104, 0.022, -0.026);
    headGroup.add(temple);
  }

  // Ears
  const earGeo = registry.track(new THREE.SphereGeometry(0.022, 10, 10));
  for (const sx of [-1, 1]) {
    const ear = new THREE.Mesh(earGeo, skinMat);
    ear.scale.set(0.52, 1.05, 0.78);
    ear.position.set(sx * 0.108, -0.002, -0.008);
    headGroup.add(ear);
  }

  // 3D Expressive Eyes (White Sclera + Dark Iris + Bright White Catchlight)
  const scleraGeo = registry.track(new THREE.SphereGeometry(0.0185, 14, 12));
  const irisGeo = registry.track(new THREE.SphereGeometry(0.011, 12, 10));
  const catchGeo = registry.track(new THREE.SphereGeometry(0.0042, 8, 8));
  const browGeo = registry.track(new THREE.TorusGeometry(0.021, 0.0042, 8, 14, Math.PI * 0.72));

  for (const sx of [-1, 1]) {
    const ex = sx * 0.039;
    const sclera = new THREE.Mesh(scleraGeo, scleraMat);
    sclera.scale.set(1.12, 0.96, 0.52);
    sclera.position.set(ex, 0.015, 0.103);
    headGroup.add(sclera);

    const iris = new THREE.Mesh(irisGeo, irisMat);
    iris.scale.set(1.0, 1.0, 0.45);
    iris.position.set(ex, 0.015, 0.111);
    headGroup.add(iris);

    const catchlight = new THREE.Mesh(catchGeo, catchlightMat);
    catchlight.position.set(ex + 0.004, 0.019, 0.1155);
    headGroup.add(catchlight);

    // Arched eyebrow centered symmetrically over eye (+Y arch)
    const brow = new THREE.Mesh(browGeo, browMat);
    brow.position.set(ex, 0.028, 0.106);
    brow.rotation.z = Math.PI * 0.14 - sx * 0.08;
    headGroup.add(brow);
  }

  // Sculpted nose
  const nose = new THREE.Mesh(
    registry.track(new THREE.SphereGeometry(0.013, 10, 10)),
    skinMat,
  );
  nose.scale.set(0.84, 1.06, 0.96);
  nose.position.set(0, -0.005, 0.114);
  headGroup.add(nose);

  // Subtle rosy cheeks
  const cheekGeo = registry.track(new THREE.SphereGeometry(0.016, 10, 8));
  for (const sx of [-1, 1]) {
    const cheek = new THREE.Mesh(cheekGeo, cheekMat);
    cheek.scale.set(1.15, 0.65, 0.25);
    cheek.position.set(sx * 0.062, -0.017, 0.092);
    headGroup.add(cheek);
  }

  // Upward-curving friendly smile arc (U-shape centered at -PI/2!)
  const smile = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.023, 0.0046, 8, 16, Math.PI * 0.72)),
    mouthMat,
  );
  smile.position.set(0, -0.024, 0.105);
  smile.rotation.z = Math.PI * 1.14;
  headGroup.add(smile);

  // Crisp translucent aerospace safety glasses
  if (opts.hasSafetyGlasses) {
    const frameMat = mats.darkSteelMat;
    const lensMat = registry.track(
      new THREE.MeshStandardMaterial({
        color: opts.glassTintHex,
        emissive: opts.glassTintHex,
        emissiveIntensity: 0.14,
        transparent: true,
        opacity: 0.26,
        roughness: 0.08,
        metalness: 0.22,
      }),
    );

    const lensGeo = registry.track(new THREE.BoxGeometry(0.044, 0.028, 0.005));
    for (const sx of [-1, 1]) {
      const lens = new THREE.Mesh(lensGeo, lensMat);
      lens.position.set(sx * 0.041, 0.015, 0.123);
      lens.rotation.y = -sx * 0.14;
      headGroup.add(lens);

      const arm = new THREE.Mesh(
        registry.track(new THREE.BoxGeometry(0.007, 0.008, 0.115)),
        frameMat,
      );
      arm.position.set(sx * 0.095, 0.019, 0.056);
      headGroup.add(arm);
    }

    const browBar = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.145, 0.006, 0.007)),
      frameMat,
    );
    browBar.position.set(0, 0.031, 0.124);
    headGroup.add(browBar);

    const bridge = new THREE.Mesh(
      registry.track(new THREE.BoxGeometry(0.022, 0.006, 0.007)),
      frameMat,
    );
    bridge.position.set(0, 0.016, 0.124);
    headGroup.add(bridge);
  }

  // Optional Aerospace Comms Headset (for Lead Engineer)
  let headsetLedMat: THREE.MeshBasicMaterial | null = null;
  if (opts.hasHeadset) {
    const band = new THREE.Mesh(
      registry.track(new THREE.TorusGeometry(0.132, 0.01, 10, 24, Math.PI * 1.05)),
      mats.robotServoMat,
    );
    band.rotation.z = -Math.PI * 0.025;
    band.position.set(0, 0.006, -0.012);
    headGroup.add(band);

    const cupGeo = registry.track(new THREE.CylinderGeometry(0.032, 0.036, 0.024, 14));
    cupGeo.rotateZ(Math.PI / 2);
    for (const sx of [-1, 1]) {
      const cup = new THREE.Mesh(cupGeo, mats.robotServoMat);
      cup.position.set(sx * 0.122, 0.0, -0.012);
      headGroup.add(cup);
    }

    headsetLedMat = registry.track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
    const ledDot = new THREE.Mesh(
      registry.track(new THREE.SphereGeometry(0.009, 10, 10)),
      headsetLedMat,
    );
    ledDot.position.set(0.136, 0.004, -0.006);
    headGroup.add(ledDot);

    // Slim curved boom mic stopping cleanly beside cheek (never occluding smile!)
    const micCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.124, -0.014, 0.0),
      new THREE.Vector3(0.118, -0.044, 0.072),
      new THREE.Vector3(0.056, -0.046, 0.122),
    ]);
    const micBoom = new THREE.Mesh(
      registry.track(new THREE.TubeGeometry(micCurve, 12, 0.0042, 8, false)),
      mats.darkSteelMat,
    );
    headGroup.add(micBoom);

    const micTip = new THREE.Mesh(
      registry.track(new THREE.SphereGeometry(0.0085, 8, 8)),
      mats.robotServoMat,
    );
    micTip.position.set(0.056, -0.046, 0.122);
    headGroup.add(micTip);
  }

  return { headGroup, headsetLedMat };
}

/**
 * Procedural CanvasTexture for the dual SCADA telemetry monitors on the Glass Console Desk.
 */
function createConsoleScreenTexture(
  variant: 'telemetry' | 'metrology',
): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 320;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#0a1220';
    ctx.fillRect(0, 0, 512, 320);

    // Subtle crisp engineering grid
    ctx.strokeStyle = 'rgba(56, 189, 248, 0.14)';
    ctx.lineWidth = 1;
    for (let x = 0; x <= 512; x += 32) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, 320);
      ctx.stroke();
    }
    for (let y = 0; y <= 320; y += 32) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(512, y);
      ctx.stroke();
    }

    // Header bar
    ctx.fillStyle = '#111c30';
    ctx.fillRect(0, 0, 512, 42);
    ctx.fillStyle = variant === 'telemetry' ? '#f59e0b' : '#22d3ee';
    ctx.fillRect(0, 0, 10, 42);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 18px ui-monospace, Consolas, monospace';
    ctx.fillText(
      variant === 'telemetry' ? 'SCADA // 5X CNC & KR-60 LIVE' : 'LASER QC // BLISK METROLOGY',
      22,
      27,
    );

    if (variant === 'telemetry') {
      // Waveform traces
      ctx.strokeStyle = '#38bdf8';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let x = 24; x <= 488; x += 8) {
        const y = 132 + Math.sin(x * 0.045) * 32 + Math.cos(x * 0.11) * 12;
        if (x === 24) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      for (let x = 24; x <= 488; x += 8) {
        const y = 162 + Math.cos(x * 0.036) * 20;
        if (x === 24) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      // KPI cards at bottom
      const cards: Array<[string, string, string]> = [
        ['OEE', '92.5%', '#34d399'],
        ['SPINDLE', '12,400 RPM', '#fbbf24'],
        ['TEMP', '58.2 C', '#38bdf8'],
      ];
      cards.forEach(([k, v, col], idx) => {
        const bx = 20 + idx * 160;
        ctx.fillStyle = 'rgba(15, 23, 42, 0.92)';
        ctx.fillRect(bx, 226, 148, 72);
        ctx.strokeStyle = col;
        ctx.lineWidth = 2;
        ctx.strokeRect(bx, 226, 148, 72);
        ctx.fillStyle = '#94a3b8';
        ctx.font = '700 13px ui-monospace, Consolas, monospace';
        ctx.fillText(k, bx + 12, 250);
        ctx.fillStyle = col;
        ctx.font = '700 20px ui-monospace, Consolas, monospace';
        ctx.fillText(v, bx + 12, 282);
      });
    } else {
      // Concentric turbine blisk scan target
      const cx = 148;
      const cy = 180;
      for (const r of [84, 58, 32]) {
        ctx.strokeStyle = r === 84 ? '#22d3ee' : 'rgba(56, 189, 248, 0.55)';
        ctx.lineWidth = r === 84 ? 3 : 1.5;
        ctx.beginPath();
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
        ctx.stroke();
      }
      // Radial turbine blade spokes
      ctx.strokeStyle = 'rgba(16, 185, 129, 0.72)';
      ctx.lineWidth = 2;
      for (let i = 0; i < 12; i += 1) {
        const ang = (i / 12) * Math.PI * 2;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * 28, cy + Math.sin(ang) * 28);
        ctx.lineTo(cx + Math.cos(ang) * 82, cy + Math.sin(ang) * 82);
        ctx.stroke();
      }

      // Right metrology specs
      ctx.fillStyle = '#e2e8f0';
      ctx.font = '700 16px ui-monospace, Consolas, monospace';
      ctx.fillText('BLISK TI-6AL-4V', 268, 96);
      ctx.fillStyle = '#22d3ee';
      ctx.font = '700 28px ui-monospace, Consolas, monospace';
      ctx.fillText('+/- 2.1 um', 268, 140);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 14px ui-monospace, Consolas, monospace';
      ctx.fillText('TOLERANCE < 5.0 um', 268, 174);
      ctx.fillText('POINTS: 48,200 PTS', 268, 202);

      // Emerald pass badge
      ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
      ctx.fillRect(268, 228, 214, 54);
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 2.5;
      ctx.strokeRect(268, 228, 214, 54);
      ctx.fillStyle = '#34d399';
      ctx.font = '700 20px ui-monospace, Consolas, monospace';
      ctx.fillText('ISO-9001 PASS', 288, 262);
    }

    // Outer border
    ctx.strokeStyle = variant === 'telemetry' ? '#38bdf8' : '#22d3ee';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 508, 316);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural glowing holographic touchpad texture for the Engineer's Glass Desk.
 */
function createTouchpadDeckTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#09111d';
    ctx.fillRect(0, 0, 256, 128);
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.strokeRect(3, 3, 250, 122);

    // Illuminated SCADA keys
    for (let r = 0; r < 3; r += 1) {
      for (let c = 0; c < 8; c += 1) {
        const kx = 14 + c * 29;
        const ky = 16 + r * 28;
        ctx.fillStyle =
          r === 0 && c >= 6
            ? 'rgba(16, 185, 129, 0.72)'
            : r === 1 && c === 0
              ? 'rgba(245, 158, 11, 0.75)'
              : 'rgba(56, 189, 248, 0.28)';
        ctx.fillRect(kx, ky, 23, 20);
        ctx.strokeStyle = 'rgba(125, 211, 252, 0.65)';
        ctx.lineWidth = 1;
        ctx.strokeRect(kx, ky, 23, 20);
      }
    }

    // Bottom status bar
    ctx.fillStyle = '#22d3ee';
    ctx.fillRect(14, 102, 162, 10);
    ctx.fillStyle = '#10b981';
    ctx.fillRect(184, 102, 58, 10);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural luminous cyan laser metrology scan-fan texture with crisp beam rays & scanlines.
 */
function createLaserScanFanTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, 256, 256);

    // Triangular laser fan radiating from top-center (128, 0) downward to (8..248, 256)
    const grad = ctx.createLinearGradient(128, 0, 128, 256);
    grad.addColorStop(0.0, 'rgba(224, 252, 255, 0.98)');
    grad.addColorStop(0.22, 'rgba(34, 211, 238, 0.72)');
    grad.addColorStop(0.75, 'rgba(6, 182, 212, 0.34)');
    grad.addColorStop(1.0, 'rgba(6, 182, 212, 0.02)');

    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(248, 256);
    ctx.lineTo(8, 256);
    ctx.closePath();
    ctx.fillStyle = grad;
    ctx.fill();

    // Crisp outer laser fan boundary beams
    ctx.strokeStyle = 'rgba(165, 243, 252, 0.92)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(14, 252);
    ctx.moveTo(128, 0);
    ctx.lineTo(242, 252);
    ctx.stroke();

    // Bright center optical axis ray
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.96)';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(128, 0);
    ctx.lineTo(128, 248);
    ctx.stroke();

    // Precision horizontal metrology scan tick bars
    ctx.strokeStyle = 'rgba(186, 230, 253, 0.55)';
    ctx.lineWidth = 1.5;
    for (let y = 40; y < 245; y += 26) {
      const halfSpan = (y / 256) * 114;
      ctx.beginPath();
      ctx.moveTo(128 - halfSpan, y);
      ctx.lineTo(128 + halfSpan, y);
      ctx.stroke();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Mounts the Living World cast & coordinated Test-Cell effects directly into the
 * AeroForge 3D Smart-Fab Bay (ZERO PointLights, 100% DisposableRegistry tracked).
 */
export function buildLivingFactoryActors(
  mats: AeroForgeMaterialKit,
  contactTex: THREE.CanvasTexture,
  registry: DisposableRegistry,
): LivingFactoryActorsRig {
  const root = new THREE.Group();
  root.name = 'aeroforge-living-world-actors';

  const screenTelemetryTex = registry.track(createConsoleScreenTexture('telemetry'));
  const screenMetrologyTex = registry.track(createConsoleScreenTexture('metrology'));
  const touchpadTex = registry.track(createTouchpadDeckTexture());
  const laserFanTex = registry.track(createLaserScanFanTexture());

  // ==========================================================================
  // 1. LEAD AEROSPACE QUALITY ENGINEER + ILLUMINATED GLASS CONSOLE STATION
  // Positioned on the right observation terrace (2.96, 0, -1.16) facing 3/4
  // across the KR-60 / CNC / Optical QA bay AND toward the hero camera!
  // ==========================================================================
  const engineerStation = new THREE.Group();
  engineerStation.name = 'lead-engineer-observation-station';
  engineerStation.position.set(2.96, 0, -1.16);
  engineerStation.rotation.y = -0.44;
  root.add(engineerStation);

  // Soft floor contact shadow beneath observation pod
  const podShadow = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(2.05, 1.72)),
    registry.track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.65,
        depthWrite: false,
      }),
    ),
  );
  podShadow.rotation.x = -Math.PI / 2;
  podShadow.position.y = 0.009;
  engineerStation.add(podShadow);

  // Raised chamfered anti-static observation platform (elevates Engineer & Console!)
  const podHeight = 0.16;
  const podDeck = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.56, podHeight, 1.24)),
    mats.darkSteelMat,
  );
  podDeck.position.set(0, podHeight * 0.5, 0);
  podDeck.castShadow = true;
  podDeck.receiveShadow = true;
  engineerStation.add(podDeck);

  // Perimeter LED status trim around observation platform (changes color with active phase!)
  const consoleLedMat = registry.track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  const trimFront = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.58, 0.032, 0.025)),
    consoleLedMat,
  );
  trimFront.position.set(0, podHeight - 0.02, 0.625);
  engineerStation.add(trimFront);

  const trimLeft = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.025, 0.032, 1.24)),
    consoleLedMat,
  );
  trimLeft.position.set(-0.785, podHeight - 0.02, 0);
  engineerStation.add(trimLeft);

  const trimRight = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.025, 0.032, 1.24)),
    consoleLedMat,
  );
  trimRight.position.set(0.785, podHeight - 0.02, 0);
  engineerStation.add(trimRight);

  // Illuminated Glass Observation & Telemetry Console Desk
  const deskGroup = new THREE.Group();
  deskGroup.position.set(0, podHeight, 0.3);
  engineerStation.add(deskGroup);

  const deskGlassMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x7dd3fc,
      emissive: 0x0c4a6e,
      emissiveIntensity: 0.42,
      transparent: true,
      opacity: 0.58,
      roughness: 0.12,
      metalness: 0.35,
    }),
  );

  // Sculpted C-frame desk legs
  const deskLegGeo = registry.track(new THREE.BoxGeometry(0.065, 0.74, 0.44));
  for (const sx of [-0.62, 0.62]) {
    const leg = new THREE.Mesh(deskLegGeo, mats.gunmetalMat);
    leg.position.set(sx, 0.37, 0);
    leg.castShadow = true;
    deskGroup.add(leg);
  }

  // Translucent glass modesty front screen with illuminated frame rail
  const deskModesty = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.22, 0.56, 0.026)),
    deskGlassMat,
  );
  deskModesty.position.set(0, 0.36, 0.19);
  deskGroup.add(deskModesty);

  const deskFrontStrip = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.36, 0.028, 0.034)),
    consoleLedMat,
  );
  deskFrontStrip.position.set(0, 0.72, 0.25);
  deskGroup.add(deskFrontStrip);

  // Smoked-glass illuminated desktop
  const deskTop = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(1.4, 0.036, 0.52)),
    deskGlassMat,
  );
  deskTop.position.set(0, 0.74, 0);
  deskTop.receiveShadow = true;
  deskGroup.add(deskTop);

  // Illuminated holographic touchpad / keyboard deck flat on console
  const touchpadMat = registry.track(
    new THREE.MeshBasicMaterial({ map: touchpadTex }),
  );
  const touchpad = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(0.46, 0.22)),
    touchpadMat,
  );
  touchpad.rotation.x = -Math.PI / 2;
  touchpad.position.set(0, 0.762, -0.05);
  deskGroup.add(touchpad);

  // Dual Wing-Mounted Glowing Telemetry Screens (Wide open center gap for Engineer's face!)
  const screenLeftMat = registry.track(
    new THREE.MeshBasicMaterial({ map: screenTelemetryTex }),
  );
  const screenRightMat = registry.track(
    new THREE.MeshBasicMaterial({ map: screenMetrologyTex }),
  );
  const monitorBezelGeo = registry.track(new THREE.BoxGeometry(0.48, 0.3, 0.024));
  const monitorPanelGeo = registry.track(new THREE.PlaneGeometry(0.44, 0.26));
  const armPostGeo = registry.track(new THREE.CylinderGeometry(0.018, 0.022, 0.3, 10));

  const monitorSpecs: Array<{
    x: number;
    yaw: number;
    mat: THREE.MeshBasicMaterial;
  }> = [
    { x: -0.5, yaw: 0.3, mat: screenLeftMat },
    { x: 0.5, yaw: -0.3, mat: screenRightMat },
  ];

  for (const ms of monitorSpecs) {
    const monGroup = new THREE.Group();
    monGroup.position.set(ms.x, 0.76, 0.08);
    monGroup.rotation.y = ms.yaw;

    const post = new THREE.Mesh(armPostGeo, mats.brushedAlumMat);
    post.position.set(0, 0.14, 0);
    monGroup.add(post);

    const bezel = new THREE.Mesh(monitorBezelGeo, mats.robotServoMat);
    bezel.position.set(0, 0.29, -0.01);
    bezel.castShadow = true;
    monGroup.add(bezel);

    // Front face (facing Engineer -Z) & Rear glow telemetry display (facing Hero Camera +Z!)
    // so the viewer immediately sees glowing SCADA graphs on BOTH monitors!
    const screenRear = new THREE.Mesh(monitorPanelGeo, ms.mat);
    screenRear.position.set(0, 0.29, 0.004);
    monGroup.add(screenRear);

    const screenFront = new THREE.Mesh(monitorPanelGeo, ms.mat);
    screenFront.rotation.y = Math.PI;
    screenFront.position.set(0, 0.29, -0.024);
    monGroup.add(screenFront);

    deskGroup.add(monGroup);
  }

  // Console Emerald Verification Ring (illuminates around desk in Phase 4 Sign-Off!)
  const consoleVerifyMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const consoleVerifyRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.92, 0.024, 12, 48)),
    consoleVerifyMat,
  );
  consoleVerifyRing.rotation.x = Math.PI / 2;
  consoleVerifyRing.position.set(0, podHeight + 0.05, 0.05);
  engineerStation.add(consoleVerifyRing);

  // Sculpted Ergonomic Studio Chair
  const chairGroup = new THREE.Group();
  chairGroup.position.set(0, podHeight, -0.26);
  engineerStation.add(chairGroup);

  const chairFabricMat = registry.track(
    new THREE.MeshStandardMaterial({ color: 0x202530, roughness: 0.72, metalness: 0.12 }),
  );
  const chairBaseStem = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.032, 0.04, 0.42, 12)),
    mats.brushedAlumMat,
  );
  chairBaseStem.position.y = 0.21;
  chairGroup.add(chairBaseStem);

  // 5-star caster spokes
  const spokeGeo = registry.track(new THREE.BoxGeometry(0.035, 0.028, 0.26));
  for (let i = 0; i < 5; i += 1) {
    const ang = (i / 5) * Math.PI * 2;
    const spoke = new THREE.Mesh(spokeGeo, mats.darkSteelMat);
    spoke.position.set(Math.sin(ang) * 0.12, 0.032, Math.cos(ang) * 0.12);
    spoke.rotation.y = ang;
    chairGroup.add(spoke);
  }

  const chairSeat = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.46, 0.075, 0.44)),
    chairFabricMat,
  );
  chairSeat.position.set(0, 0.44, 0.02);
  chairSeat.castShadow = true;
  chairGroup.add(chairSeat);

  const chairBack = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.42, 0.56, 0.065)),
    chairFabricMat,
  );
  chairBack.position.set(0, 0.74, -0.19);
  chairBack.rotation.x = -0.1;
  chairBack.castShadow = true;
  chairGroup.add(chairBack);

  const chairAmberAccent = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.36, 0.032, 0.072)),
    mats.safetyAmberMat,
  );
  chairAmberAccent.position.set(0, 0.96, -0.21);
  chairGroup.add(chairAmberAccent);

  // Sculpted Lead Aerospace Quality Engineer (Seated!)
  const engRoot = new THREE.Group();
  engRoot.position.set(0, podHeight + 0.48, -0.22);
  engRoot.scale.setScalar(1.06);
  engineerStation.add(engRoot);

  const engJacketMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x26547c,
      emissive: 0x0b1f33,
      emissiveIntensity: 0.22,
      roughness: 0.48,
      metalness: 0.14,
    }),
  );
  const engShirtMat = registry.track(
    new THREE.MeshStandardMaterial({ color: 0xeaf1f8, roughness: 0.55, metalness: 0.02 }),
  );
  const engTrouserMat = registry.track(
    new THREE.MeshStandardMaterial({ color: 0x1e2430, roughness: 0.68, metalness: 0.08 }),
  );
  const engSkinHandMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xf4c29f,
      emissive: 0x341a0d,
      emissiveIntensity: 0.14,
      roughness: 0.52,
    }),
  );

  // Seated pelvis & legs (thighs forward, shins down to platform deck)
  const engPelvis = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.32, 0.13, 0.24)),
    engTrouserMat,
  );
  engPelvis.position.set(0, 0.02, 0.02);
  engRoot.add(engPelvis);

  const thighGeo = registry.track(new THREE.CylinderGeometry(0.064, 0.056, 0.36, 12));
  thighGeo.rotateX(Math.PI / 2);
  const shinGeo = registry.track(new THREE.CylinderGeometry(0.052, 0.044, 0.38, 12));
  const shoeGeo = registry.track(new THREE.BoxGeometry(0.095, 0.06, 0.18));

  for (const sx of [-1, 1]) {
    const thigh = new THREE.Mesh(thighGeo, engTrouserMat);
    thigh.position.set(sx * 0.092, 0.03, 0.19);
    engRoot.add(thigh);

    const shin = new THREE.Mesh(shinGeo, engTrouserMat);
    shin.position.set(sx * 0.092, -0.17, 0.34);
    engRoot.add(shin);

    const shoe = new THREE.Mesh(shoeGeo, mats.robotServoMat);
    shoe.position.set(sx * 0.092, -0.39, 0.39);
    engRoot.add(shoe);
  }

  // Engineer Articulated Torso Pivot
  const engTorsoPivot = new THREE.Group();
  engTorsoPivot.position.set(0, 0.09, 0);
  engRoot.add(engTorsoPivot);

  const engTorso = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.35, 0.44, 0.21)),
    engJacketMat,
  );
  engTorso.position.set(0, 0.23, 0);
  engTorso.castShadow = true;
  engTorsoPivot.add(engTorso);

  // Crisp white shirt V-front & tailored amber aerospace collar trim + chest ID badge
  const shirtCollar = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.115, 0.18, 0.218)),
    engShirtMat,
  );
  shirtCollar.position.set(0, 0.35, 0.006);
  engTorsoPivot.add(shirtCollar);

  const shoulderTrim = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.32, 0.028, 0.218)),
    mats.safetyAmberMat,
  );
  shoulderTrim.position.set(0, 0.435, 0);
  engTorsoPivot.add(shoulderTrim);

  const idBadge = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.055, 0.072, 0.012)),
    registry.track(new THREE.MeshBasicMaterial({ color: 0x7dd3fc })),
  );
  idBadge.position.set(0.09, 0.29, 0.112);
  engTorsoPivot.add(idBadge);

  // Engineer Articulated Head Pivot
  const engHeadPivot = new THREE.Group();
  engHeadPivot.position.set(0, 0.59, 0.015);
  engTorsoPivot.add(engHeadPivot);

  const { headGroup: engHead, headsetLedMat: engHeadsetLedMat } = buildSculptedHumanHead(
    {
      skinHex: 0xf5c5a2,
      hairHex: 0x1e1918,
      hasHeadset: true,
      hasSafetyGlasses: true,
      glassTintHex: 0x93c5fd,
    },
    mats,
    registry,
  );
  engHeadPivot.add(engHead);

  // Shared limb geometries (with rounded shoulder caps for organic tailored silhouettes!)
  const shoulderCapGeo = registry.track(new THREE.SphereGeometry(0.054, 12, 10));
  const upperArmGeo = registry.track(new THREE.CylinderGeometry(0.048, 0.042, 0.26, 12));
  upperArmGeo.translate(0, -0.13, 0);
  const forearmGeo = registry.track(new THREE.CylinderGeometry(0.04, 0.034, 0.24, 12));
  forearmGeo.translate(0, -0.12, 0);
  const handGeo = registry.track(new THREE.SphereGeometry(0.038, 10, 10));

  // Engineer Left Arm (+X) holding illuminated Engineering Inspection Tablet
  const engLeftShoulder = new THREE.Group();
  engLeftShoulder.position.set(0.205, 0.405, 0.01);
  engTorsoPivot.add(engLeftShoulder);
  engLeftShoulder.add(new THREE.Mesh(shoulderCapGeo, engJacketMat));
  const engLeftUpper = new THREE.Mesh(upperArmGeo, engJacketMat);
  engLeftUpper.castShadow = true;
  engLeftShoulder.add(engLeftUpper);

  const engLeftElbow = new THREE.Group();
  engLeftElbow.position.set(0, -0.25, 0);
  engLeftShoulder.add(engLeftElbow);
  const engLeftForearm = new THREE.Mesh(forearmGeo, engJacketMat);
  engLeftElbow.add(engLeftForearm);
  const engLeftHand = new THREE.Mesh(handGeo, engSkinHandMat);
  engLeftHand.position.set(0, -0.245, 0);
  engLeftElbow.add(engLeftHand);

  // Slim glowing engineering tablet attached to Engineer's left hand
  const engTabletGroup = new THREE.Group();
  engTabletGroup.position.set(-0.02, -0.25, 0.05);
  engTabletGroup.rotation.x = Math.PI * 0.5 - 0.28;
  engLeftElbow.add(engTabletGroup);

  const tabletBody = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.2, 0.015, 0.26)),
    mats.robotServoMat,
  );
  engTabletGroup.add(tabletBody);
  const engTabletScreenMat = registry.track(new THREE.MeshBasicMaterial({ color: 0x38bdf8 }));
  const tabletScreen = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(0.175, 0.23)),
    engTabletScreenMat,
  );
  tabletScreen.rotation.x = -Math.PI / 2;
  tabletScreen.position.y = 0.009;
  engTabletGroup.add(tabletScreen);
  // Subtle underside edge glow so tablet reads clearly from hero camera angle
  const tabletBackGlow = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.208, 0.008, 0.268)),
    engTabletScreenMat,
  );
  tabletBackGlow.position.y = 0.002;
  engTabletGroup.add(tabletBackGlow);

  // Engineer Right Arm (-X) typing / stylus tapping on illuminated console deck
  const engRightShoulder = new THREE.Group();
  engRightShoulder.position.set(-0.205, 0.405, 0.01);
  engTorsoPivot.add(engRightShoulder);
  engRightShoulder.add(new THREE.Mesh(shoulderCapGeo, engJacketMat));
  const engRightUpper = new THREE.Mesh(upperArmGeo, engJacketMat);
  engRightUpper.castShadow = true;
  engRightShoulder.add(engRightUpper);

  const engRightElbow = new THREE.Group();
  engRightElbow.position.set(0, -0.25, 0);
  engRightShoulder.add(engRightElbow);
  const engRightForearm = new THREE.Mesh(forearmGeo, engJacketMat);
  engRightElbow.add(engRightForearm);
  const engRightHand = new THREE.Mesh(handGeo, engSkinHandMat);
  engRightHand.position.set(0, -0.245, 0);
  engRightElbow.add(engRightHand);

  // Slim stylus pen in right hand
  const stylus = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.006, 0.004, 0.13, 8)),
    registry.track(new THREE.MeshBasicMaterial({ color: 0xfbbf24 })),
  );
  stylus.rotation.x = Math.PI * 0.42;
  stylus.position.set(0, -0.255, 0.055);
  engRightElbow.add(stylus);

  // ==========================================================================
  // 2. ROBOTICS CALIBRATION TECHNICIAN + AEROSPACE TURBINE METROLOGY BAY
  // Standing cleanly outside left barrier at (-3.76, 0, +0.26), facing +0.82 rad
  // (open 3/4 portrait toward hero camera!), clearly separated from Turbine
  // Pedestal (-3.00, 0, +0.72) so the luminous cyan laser fan sweeps open air!
  // ==========================================================================
  const techBaseX = -3.76;
  const techBaseZ = 0.26;
  const techRoot = new THREE.Group();
  techRoot.name = 'robotics-calibration-technician';
  techRoot.position.set(techBaseX, 0, techBaseZ);
  techRoot.rotation.y = 0.82;
  techRoot.scale.setScalar(1.06);
  root.add(techRoot);

  // Soft floor contact shadow under Technician
  const techShadow = new THREE.Mesh(
    registry.track(new THREE.PlaneGeometry(0.82, 0.82)),
    registry.track(
      new THREE.MeshBasicMaterial({
        map: contactTex,
        transparent: true,
        opacity: 0.68,
        depthWrite: false,
      }),
    ),
  );
  techShadow.rotation.x = -Math.PI / 2;
  techShadow.position.y = 0.01;
  techRoot.add(techShadow);

  const techSuitMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0x262e3d,
      roughness: 0.62,
      metalness: 0.1,
    }),
  );
  const hiVisVestMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xd9f99d,
      emissive: 0x4d7c0f,
      emissiveIntensity: 0.35,
      roughness: 0.38,
      metalness: 0.06,
    }),
  );
  const reflectiveStripeMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xf8fafc,
      emissive: 0x94a3b8,
      emissiveIntensity: 0.45,
      roughness: 0.2,
      metalness: 0.65,
    }),
  );
  const techSkinHandMat = registry.track(
    new THREE.MeshStandardMaterial({
      color: 0xeeb78e,
      emissive: 0x2d160b,
      emissiveIntensity: 0.14,
      roughness: 0.52,
    }),
  );

  // Standing Legs grounded cleanly at y = 0
  const standLegGeo = registry.track(new THREE.CylinderGeometry(0.062, 0.048, 0.78, 12));
  const bootGeo = registry.track(new THREE.BoxGeometry(0.105, 0.085, 0.21));
  for (const sx of [-1, 1]) {
    const leg = new THREE.Mesh(standLegGeo, techSuitMat);
    leg.position.set(sx * 0.095, 0.46, 0);
    leg.castShadow = true;
    techRoot.add(leg);

    const boot = new THREE.Mesh(bootGeo, mats.robotServoMat);
    boot.position.set(sx * 0.095, 0.042, 0.032);
    boot.castShadow = true;
    techRoot.add(boot);
  }

  // Technician Torso Pivot (hips at y = 0.85)
  const techTorsoPivot = new THREE.Group();
  techTorsoPivot.position.set(0, 0.85, 0);
  techRoot.add(techTorsoPivot);

  const techPelvis = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.32, 0.14, 0.2)),
    techSuitMat,
  );
  techPelvis.position.set(0, 0.04, 0);
  techTorsoPivot.add(techPelvis);

  // Crisp High-Vis Safety Lab Vest over dark technical suit
  const techVest = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.36, 0.46, 0.225)),
    hiVisVestMat,
  );
  techVest.position.set(0, 0.31, 0);
  techVest.castShadow = true;
  techTorsoPivot.add(techVest);

  // Horizontal & vertical silver reflective high-vis stripes
  const hStripeGeo = registry.track(new THREE.BoxGeometry(0.372, 0.042, 0.236));
  for (const sy of [0.18, 0.31]) {
    const stripe = new THREE.Mesh(hStripeGeo, reflectiveStripeMat);
    stripe.position.set(0, sy, 0);
    techTorsoPivot.add(stripe);
  }
  const vStripeGeo = registry.track(new THREE.BoxGeometry(0.04, 0.22, 0.236));
  for (const sx of [-0.1, 0.1]) {
    const vStripe = new THREE.Mesh(vStripeGeo, reflectiveStripeMat);
    vStripe.position.set(sx, 0.42, 0);
    techTorsoPivot.add(vStripe);
  }

  // Technician Head Pivot
  const techHeadPivot = new THREE.Group();
  techHeadPivot.position.set(0, 0.68, 0.012);
  techTorsoPivot.add(techHeadPivot);

  const { headGroup: techHead } = buildSculptedHumanHead(
    {
      skinHex: 0xf0bc96,
      hairHex: 0x261d17,
      hasHeadset: false,
      hasSafetyGlasses: true,
      glassTintHex: 0x67e8f9,
    },
    mats,
    registry,
  );
  techHeadPivot.add(techHead);

  // Technician Left Arm (+X, pedestal side!) holding the Active Cyan Laser Metrology Scanner!
  const techLeftShoulder = new THREE.Group();
  techLeftShoulder.position.set(0.21, 0.485, 0.01);
  techTorsoPivot.add(techLeftShoulder);
  techLeftShoulder.add(new THREE.Mesh(shoulderCapGeo, techSuitMat));
  const techLeftUpper = new THREE.Mesh(upperArmGeo, techSuitMat);
  techLeftUpper.castShadow = true;
  techLeftShoulder.add(techLeftUpper);

  const techLeftElbow = new THREE.Group();
  techLeftElbow.position.set(0, -0.25, 0);
  techLeftShoulder.add(techLeftElbow);
  const techLeftForearm = new THREE.Mesh(forearmGeo, techSuitMat);
  techLeftElbow.add(techLeftForearm);
  const techLeftHand = new THREE.Mesh(handGeo, techSkinHandMat);
  techLeftHand.position.set(0, -0.245, 0);
  techLeftElbow.add(techLeftHand);

  // Sculpted Handheld Cyan Laser Metrology Scanner Gun (rotated +PI/2 so barrel aligns forward!)
  const scannerGroup = new THREE.Group();
  scannerGroup.position.set(0.0, -0.25, 0.01);
  scannerGroup.rotation.x = Math.PI * 0.5;
  techLeftElbow.add(scannerGroup);

  const scannerGrip = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.044, 0.11, 0.055)),
    mats.safetyAmberMat,
  );
  scannerGrip.position.set(0, -0.02, 0);
  scannerGroup.add(scannerGrip);

  const scannerBody = new THREE.Mesh(
    registry.track(new THREE.BoxGeometry(0.078, 0.094, 0.22)),
    mats.darkSteelMat,
  );
  scannerBody.position.set(0, 0.052, 0.075);
  scannerBody.castShadow = true;
  scannerGroup.add(scannerBody);

  const scannerLensMat = registry.track(new THREE.MeshBasicMaterial({ color: 0x22d3ee }));
  const scannerLens = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.032, 0.036, 0.028, 14)),
    scannerLensMat,
  );
  scannerLens.rotation.x = Math.PI / 2;
  scannerLens.position.set(0, 0.052, 0.19);
  scannerGroup.add(scannerLens);

  // Dramatic Sweeping Cyan Laser Metrology Scan Fan (spans cleanly across open air to turbine!)
  const laserFanGroup = new THREE.Group();
  laserFanGroup.position.set(0, 0.052, 0.2);
  scannerGroup.add(laserFanGroup);

  const laserFanMat = registry.track(
    new THREE.MeshBasicMaterial({
      map: laserFanTex,
      color: 0x67e8f9,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );

  // Crossed dual translucent scan planes (horizontal fan + vertical metrology fan)
  const fanGeo = registry.track(new THREE.PlaneGeometry(0.7, 0.86));
  fanGeo.translate(0, -0.43, 0);
  fanGeo.rotateX(-Math.PI / 2);

  const laserFanHoriz = new THREE.Mesh(fanGeo, laserFanMat);
  laserFanGroup.add(laserFanHoriz);

  const laserFanVert = new THREE.Mesh(fanGeo, laserFanMat);
  laserFanVert.rotation.z = Math.PI / 2;
  laserFanGroup.add(laserFanVert);

  // Precision bright cyan optical core ray + twin outer boundary laser rays
  const laserRayMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0xa5f3fc,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const laserCoreRay = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.012, 0.018, 0.84, 8)),
    laserRayMat,
  );
  laserCoreRay.rotation.x = Math.PI / 2;
  laserCoreRay.position.set(0, 0, 0.42);
  laserFanGroup.add(laserCoreRay);

  const edgeRayGeo = registry.track(new THREE.CylinderGeometry(0.007, 0.009, 0.88, 6));
  edgeRayGeo.rotateX(Math.PI / 2);
  edgeRayGeo.translate(0, 0, 0.44);
  for (const ang of [-0.34, 0.34]) {
    const edgeRay = new THREE.Mesh(edgeRayGeo, laserRayMat);
    edgeRay.rotation.y = ang;
    laserFanGroup.add(edgeRay);
  }

  // Technician Right Arm (-X, open outer silhouette for Sign-Off Approval Gesture!)
  const techRightShoulder = new THREE.Group();
  techRightShoulder.position.set(-0.21, 0.485, 0.01);
  techTorsoPivot.add(techRightShoulder);
  techRightShoulder.add(new THREE.Mesh(shoulderCapGeo, techSuitMat));
  const techRightUpper = new THREE.Mesh(upperArmGeo, techSuitMat);
  techRightUpper.castShadow = true;
  techRightShoulder.add(techRightUpper);

  const techRightElbow = new THREE.Group();
  techRightElbow.position.set(0, -0.25, 0);
  techRightShoulder.add(techRightElbow);
  const techRightForearm = new THREE.Mesh(forearmGeo, techSuitMat);
  techRightElbow.add(techRightForearm);
  const techRightHand = new THREE.Mesh(handGeo, techSkinHandMat);
  techRightHand.position.set(0, -0.245, 0);
  techRightElbow.add(techRightHand);

  // Subtle green approval wrist indicator / calibration beacon on right wrist
  const techApproveLedMat = registry.track(
    new THREE.MeshBasicMaterial({ color: 0x10b981, transparent: true, opacity: 0.25 }),
  );
  const techWristBand = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.042, 0.011, 8, 16)),
    techApproveLedMat,
  );
  techWristBand.rotation.x = Math.PI / 2;
  techWristBand.position.set(0, -0.21, 0);
  techRightElbow.add(techWristBand);

  // ==========================================================================
  // 3. AEROSPACE TURBINE METROLOGY INSPECTION BAY PEDESTAL
  // Positioned cleanly at (-3.00, 0, +0.72) — open bay span for cyan laser fan!
  // ==========================================================================
  const metroBayGroup = new THREE.Group();
  metroBayGroup.name = 'aerospace-turbine-metrology-bay';
  metroBayGroup.position.set(-3.0, 0, 0.72);
  root.add(metroBayGroup);

  const pedProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.22, 0.0),
    new THREE.Vector2(0.2, 0.08),
    new THREE.Vector2(0.14, 0.16),
    new THREE.Vector2(0.13, 0.84),
    new THREE.Vector2(0.19, 0.9),
    new THREE.Vector2(0.19, 0.96),
    new THREE.Vector2(0.0, 0.96),
  ];
  const metroPedestal = new THREE.Mesh(
    registry.track(normalizeBoxUvs(new THREE.LatheGeometry(pedProfile, 22), 1.8)),
    mats.darkSteelMat,
  );
  metroPedestal.castShadow = true;
  metroPedestal.receiveShadow = true;
  metroBayGroup.add(metroPedestal);

  const pedCollar = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.185, 0.016, 10, 28)),
    consoleLedMat,
  );
  pedCollar.rotation.x = Math.PI / 2;
  pedCollar.position.y = 0.94;
  metroBayGroup.add(pedCollar);

  // Sculpted 12-Blade Titanium Aerospace Turbine Workpiece on Metrology Rotary Chuck
  const metroTurbineGroup = new THREE.Group();
  metroTurbineGroup.position.set(0, 0.98, 0);
  metroBayGroup.add(metroTurbineGroup);

  const bliskHubProfile = [
    new THREE.Vector2(0.0, 0.0),
    new THREE.Vector2(0.17, 0.0),
    new THREE.Vector2(0.15, 0.055),
    new THREE.Vector2(0.095, 0.15),
    new THREE.Vector2(0.045, 0.24),
    new THREE.Vector2(0.0, 0.25),
  ];
  const bliskHub = new THREE.Mesh(
    registry.track(normalizeBoxUvs(new THREE.LatheGeometry(bliskHubProfile, 22), 2.8)),
    mats.brushedAlumMat,
  );
  bliskHub.castShadow = true;
  metroTurbineGroup.add(bliskHub);

  // 12 Instanced Sculpted Turbine Blades (1 draw call!)
  const mBladeGeo = registry.track(new THREE.BoxGeometry(0.095, 0.155, 0.016));
  const mBladeInst = new THREE.InstancedMesh(mBladeGeo, mats.brushedAlumMat, 12);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < 12; i += 1) {
    const theta = (i / 12) * Math.PI * 2;
    dummy.position.set(Math.cos(theta) * 0.125, 0.11, Math.sin(theta) * 0.125);
    dummy.rotation.set(0.24, -theta, 0.28);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    mBladeInst.setMatrixAt(i, dummy.matrix);
  }
  mBladeInst.instanceMatrix.needsUpdate = true;
  metroTurbineGroup.add(mBladeInst);

  // Sweeping Cyan Laser Metrology Scan Ring & Cylinder Sheet on Metrology Turbine
  const metroLaserRingMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const metroLaserRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.25, 0.015, 10, 36)),
    metroLaserRingMat,
  );
  metroLaserRing.rotation.x = Math.PI / 2;
  metroLaserRing.position.y = 1.12;
  metroBayGroup.add(metroLaserRing);

  const metroLaserCylinderMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  const metroLaserCylinder = new THREE.Mesh(
    registry.track(new THREE.CylinderGeometry(0.24, 0.24, 0.34, 28, 1, true)),
    metroLaserCylinderMat,
  );
  metroLaserCylinder.position.y = 1.14;
  metroBayGroup.add(metroLaserCylinder);

  // Emerald Sign-Off Verification Ring around Metrology Turbine
  const metroVerifyRingMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const metroVerifyRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.29, 0.02, 12, 36)),
    metroVerifyRingMat,
  );
  metroVerifyRing.rotation.x = Math.PI / 2;
  metroVerifyRing.position.y = 1.1;
  metroBayGroup.add(metroVerifyRing);

  // ==========================================================================
  // 4. DYNAMIC TEST-CELL EFFECTS AT 5-AXIS CNC TURBINE CHUCK
  // Centered at FACTORY_LAYOUT.cncChuckPos (-0.98, 0.94, -0.88)
  // ==========================================================================
  const cncEffectsGroup = new THREE.Group();
  cncEffectsGroup.name = 'cnc-dynamic-test-cell-effects';
  cncEffectsGroup.position.set(
    FACTORY_LAYOUT.cncChuckPos.x,
    FACTORY_LAYOUT.cncChuckPos.y,
    FACTORY_LAYOUT.cncChuckPos.z,
  );
  root.add(cncEffectsGroup);

  // 3 Concentric Pulsing Amber CNC Thermal Plume Rings (Phase 2: Machining!)
  const thermalRings: Array<{ mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; phaseOffset: number }> = [];
  for (let i = 0; i < 3; i += 1) {
    const rMat = registry.track(
      new THREE.MeshBasicMaterial({
        color: i === 0 ? 0xfbbf24 : i === 1 ? 0xf59e0b : 0xf97316,
        transparent: true,
        opacity: 0.0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    const rMesh = new THREE.Mesh(
      registry.track(new THREE.TorusGeometry(0.32 + i * 0.09, 0.016, 10, 36)),
      rMat,
    );
    rMesh.rotation.x = Math.PI / 2;
    rMesh.position.y = 0.16 + i * 0.16;
    cncEffectsGroup.add(rMesh);
    thermalRings.push({ mesh: rMesh, mat: rMat, phaseOffset: i * 0.33 });
  }

  // Cyan Precision Laser Metrology Sweep Halo over CNC Turbine (Phase 3: Laser QC!)
  const cncLaserSweepMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x22d3ee,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const cncLaserSweepRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.42, 0.018, 10, 40)),
    cncLaserSweepMat,
  );
  cncLaserSweepRing.rotation.x = Math.PI / 2;
  cncLaserSweepRing.position.y = 0.24;
  cncEffectsGroup.add(cncLaserSweepRing);

  // Emerald Verification Sign-Off Ring around CNC Turbine Cell (Phase 4: Sign-Off!)
  const cncVerifyRingMat = registry.track(
    new THREE.MeshBasicMaterial({
      color: 0x10b981,
      transparent: true,
      opacity: 0.0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  const cncVerifyRing = new THREE.Mesh(
    registry.track(new THREE.TorusGeometry(0.46, 0.022, 12, 44)),
    cncVerifyRingMat,
  );
  cncVerifyRing.rotation.x = Math.PI / 2;
  cncVerifyRing.position.y = 0.22;
  cncEffectsGroup.add(cncVerifyRing);

  // Pre-allocated scratch color (zero per-frame allocations!)
  const phaseColorScratch = new THREE.Color(0x38bdf8);

  // Smoothly damped posture scalar state (zero GC allocations!)
  let engLeanCur = 0.04;
  let engHeadYawCur = 0.0;
  let engHeadPitchCur = 0.05;
  let engLeftRaiseCur = 0.0;
  let engRightTypeCur = 0.0;

  let techStepCur = 0.0;
  let techYawOffsetCur = 0.0;
  let techScannerRaiseCur = 0.15;
  let techApproveRaiseCur = 0.0;

  const damp = (cur: number, target: number, speed: number, dt: number): number => {
    const a = 1 - Math.exp(-speed * Math.min(0.05, Math.max(0, dt)));
    return cur + (target - cur) * a;
  };

  return {
    root,
    update(director, elapsed, dt, isThermal, _cutawayActive) {
      const clampedDt = Math.min(0.05, Math.max(0, dt));
      const spec = getLivingActivityPhaseSpec(director.activePhase);

      // 1. Update Phase Accent Color on Observation Console & Pedestal LEDs
      phaseColorScratch.setHex(spec.accentHexNum);
      consoleLedMat.color.lerp(phaseColorScratch, 1 - Math.exp(-7 * clampedDt));
      engTabletScreenMat.color.copy(consoleLedMat.color);
      if (engHeadsetLedMat) {
        engHeadsetLedMat.color.copy(consoleLedMat.color);
      }

      // 2. Lead Aerospace Quality Engineer Choreography
      const breath = Math.sin(elapsed * 2.15) * 0.008;
      let targetLean = 0.04;
      let targetHeadYaw = Math.sin(elapsed * 0.72) * 0.34;
      let targetHeadPitch = 0.08 + Math.sin(elapsed * 1.1) * 0.04;
      let targetLeftRaise = 0.1;
      let targetRightType = 0.35;

      if (spec.engineerPosture === 'typing-focused') {
        targetLean = 0.2;
        targetHeadYaw = -0.18 + Math.sin(elapsed * 1.9) * 0.16;
        targetHeadPitch = 0.18;
        targetLeftRaise = 0.0;
        targetRightType = 1.0;
      } else if (spec.engineerPosture === 'approving-tablet') {
        targetLean = 0.02;
        targetHeadYaw = -0.32 + Math.sin(elapsed * 1.2) * 0.08;
        targetHeadPitch = 0.04 + Math.sin(elapsed * 4.2) * 0.09; // approving head nods!
        targetLeftRaise = 1.0;
        targetRightType = 0.25;
      } else if (spec.engineerPosture === 'logging-pass') {
        targetLean = -0.02;
        targetHeadYaw = Math.sin(elapsed * 0.9) * 0.15;
        targetHeadPitch = 0.02 + Math.sin(elapsed * 3.2) * 0.07;
        targetLeftRaise = 0.45;
        targetRightType = 0.65;
      }

      engLeanCur = damp(engLeanCur, targetLean, 5.5, clampedDt);
      engHeadYawCur = damp(engHeadYawCur, targetHeadYaw, 5.2, clampedDt);
      engHeadPitchCur = damp(engHeadPitchCur, targetHeadPitch, 5.2, clampedDt);
      engLeftRaiseCur = damp(engLeftRaiseCur, targetLeftRaise, 5.8, clampedDt);
      engRightTypeCur = damp(engRightTypeCur, targetRightType, 6.2, clampedDt);

      engTorsoPivot.position.y = 0.09 + breath;
      engTorsoPivot.rotation.x = engLeanCur;
      engHeadPivot.rotation.y = engHeadYawCur;
      engHeadPivot.rotation.x = engHeadPitchCur;

      // Engineer Left Arm (Tablet inspection lift vs console rest)
      engLeftShoulder.rotation.x = -0.42 - engLeftRaiseCur * 0.28;
      engLeftShoulder.rotation.z = 0.14 - engLeftRaiseCur * 0.1;
      engLeftElbow.rotation.x = -0.68 - engLeftRaiseCur * 0.28;
      engTabletGroup.rotation.x = Math.PI * 0.5 - 0.34 - engLeftRaiseCur * 0.18;

      // Engineer Right Arm (Typing / stylus motion over illuminated glass touchpad)
      const typeTap = Math.sin(elapsed * (spec.engineerPosture === 'typing-focused' ? 11.5 : 4.2));
      engRightShoulder.rotation.x = -0.48 - engRightTypeCur * 0.16 + typeTap * 0.045 * engRightTypeCur;
      engRightShoulder.rotation.z = -0.14 + Math.cos(elapsed * 5.4) * 0.05 * engRightTypeCur;
      engRightElbow.rotation.x = -0.76 + typeTap * 0.09 * engRightTypeCur;

      // 3. Robotics Calibration Technician Choreography
      let targetStep = 0.0;
      let targetTechYaw = 0.0;
      let targetScanRaise = 0.16;
      let targetApproveRaise = 0.0;

      if (spec.technicianPosture === 'clear-stance') {
        targetStep = -0.12; // protective step back during high-RPM machining
        targetTechYaw = 0.12;
        targetScanRaise = 0.05;
        targetApproveRaise = 0.0;
      } else if (spec.technicianPosture === 'scanning-laser') {
        targetStep = 0.12; // step slightly closer to metrology bay!
        targetTechYaw = 0.14;
        targetScanRaise = 1.0;
        targetApproveRaise = 0.0;
      } else if (spec.technicianPosture === 'approve-salute') {
        targetStep = 0.04;
        targetTechYaw = -0.06;
        targetScanRaise = 0.08;
        targetApproveRaise = 1.0;
      }

      techStepCur = damp(techStepCur, targetStep, 4.8, clampedDt);
      techYawOffsetCur = damp(techYawOffsetCur, targetTechYaw, 4.8, clampedDt);
      techScannerRaiseCur = damp(techScannerRaiseCur, targetScanRaise, 6.2, clampedDt);
      techApproveRaiseCur = damp(techApproveRaiseCur, targetApproveRaise, 5.8, clampedDt);

      // Step cleanly along technician's forward vector toward metrology bay
      techRoot.position.set(
        techBaseX + techStepCur * 0.65,
        0,
        techBaseZ + techStepCur * 0.42,
      );
      techRoot.rotation.y = 0.82 + techYawOffsetCur;

      techTorsoPivot.position.y = 0.85 + Math.sin(elapsed * 2.4 + 1.1) * 0.008;
      techTorsoPivot.rotation.x = techScannerRaiseCur * 0.06;

      const sweepAngle = (director.laserScanSweep01 - 0.5) * 0.46;
      techHeadPivot.rotation.y =
        spec.technicianPosture === 'scanning-laser'
          ? 0.08 + sweepAngle * 0.35
          : spec.technicianPosture === 'approve-salute'
            ? -0.18 + Math.sin(elapsed * 2.8) * 0.08
            : -0.1 + Math.sin(elapsed * 0.9) * 0.16;
      techHeadPivot.rotation.x =
        spec.technicianPosture === 'scanning-laser'
          ? 0.1
          : spec.technicianPosture === 'approve-salute'
            ? -0.04 + Math.sin(elapsed * 3.6) * 0.07
            : 0.03;

      // Left arm (+X) aims sculpted Cyan Laser Metrology Scanner straight across open air at turbine blisk!
      techLeftShoulder.rotation.x = -0.18 - techScannerRaiseCur * 0.6;
      techLeftShoulder.rotation.y = techScannerRaiseCur * (-0.19 + sweepAngle * 0.42);
      techLeftShoulder.rotation.z = 0.05;
      techLeftElbow.rotation.x = -0.24 - techScannerRaiseCur * 0.44;

      // Right arm (-X) raises crisp approval gesture during Sign-Off!
      techRightShoulder.rotation.x =
        -0.14 - techApproveRaiseCur * 1.18 - techScannerRaiseCur * 0.22;
      techRightShoulder.rotation.z =
        -0.08 - techApproveRaiseCur * 0.24 + Math.sin(elapsed * 3.2) * 0.04 * techApproveRaiseCur;
      techRightElbow.rotation.x = -0.24 - techApproveRaiseCur * 0.88;
      techApproveLedMat.opacity = 0.2 + director.verifyRingLevel * 0.8;

      // 4. Sweeping Cyan Laser Metrology Fan & Turbine Scan Effects
      const scanLvl = director.laserScanLevel;
      const scanActive = scanLvl > 0.04;
      laserFanGroup.visible = scanActive;
      if (scanActive) {
        const pulse = 0.86 + 0.14 * Math.sin(elapsed * 16.0);
        laserFanMat.opacity = scanLvl * 0.94 * pulse;
        laserRayMat.opacity = scanLvl * 0.96 * pulse;
        laserFanGroup.rotation.y = sweepAngle * 0.42;
        laserFanGroup.rotation.x = Math.sin(elapsed * 4.2) * 0.1;
        scannerLensMat.color.setHex(0xa5f3fc);
      } else {
        scannerLensMat.color.setHex(0x164e63);
      }

      // Spin Metrology Titanium Turbine Blisk proportional to active phase spindle boost
      metroTurbineGroup.rotation.y += clampedDt * (1.25 * director.spindleSpeedMultiplier);

      // Metrology Bay Cyan Scan Ring + Cylinder Sheet
      metroLaserRing.visible = scanLvl > 0.08;
      metroLaserCylinder.visible = scanLvl > 0.08;
      if (scanLvl > 0.08) {
        const sweepY = 0.99 + director.laserScanSweep01 * 0.28;
        metroLaserRing.position.y = sweepY;
        metroLaserRingMat.opacity = scanLvl * 0.94;
        metroLaserCylinderMat.opacity = scanLvl * 0.34;
      }

      // CNC Laser Sweep Ring (coordinated during Phase 3 Laser QC!)
      cncLaserSweepRing.visible = scanLvl > 0.08;
      if (scanLvl > 0.08) {
        cncLaserSweepRing.position.y = 0.12 + director.laserScanSweep01 * 0.36;
        cncLaserSweepRing.scale.setScalar(0.95 + 0.08 * Math.sin(elapsed * 8.0));
        cncLaserSweepMat.opacity = scanLvl * 0.86;
      }

      // 5. Dynamic CNC Thermal Plume Rings (Phase 2: Machining!)
      const thLvl = director.thermalHaloLevel;
      for (let i = 0; i < thermalRings.length; i += 1) {
        const tr = thermalRings[i];
        tr.mesh.visible = thLvl > 0.06;
        if (thLvl > 0.06) {
          const cycle = (elapsed * 0.95 + tr.phaseOffset) % 1.0;
          tr.mesh.position.y = 0.1 + cycle * 0.62;
          const sc = 0.82 + cycle * 0.56;
          tr.mesh.scale.set(sc, sc, 1);
          const env = Math.sin(cycle * Math.PI);
          tr.mat.opacity = thLvl * env * (isThermal ? 0.95 : 0.82);
        }
      }

      // 6. Emerald Sign-Off Verification Rings (Phase 4: Sign-Off!)
      const vLvl = director.verifyRingLevel;
      const vPulse = 0.86 + 0.14 * Math.sin(elapsed * 5.2);
      consoleVerifyRing.visible = vLvl > 0.04;
      metroVerifyRing.visible = vLvl > 0.04;
      cncVerifyRing.visible = vLvl > 0.04;

      if (vLvl > 0.04) {
        consoleVerifyMat.opacity = vLvl * 0.85 * vPulse;
        consoleVerifyRing.scale.setScalar(0.98 + 0.04 * Math.sin(elapsed * 4.0));

        metroVerifyRingMat.opacity = vLvl * 0.9 * vPulse;
        metroVerifyRing.position.y = 1.08 + Math.sin(elapsed * 3.0) * 0.05;

        cncVerifyRingMat.opacity = vLvl * 0.86 * vPulse;
        cncVerifyRing.position.y = 0.24 + Math.sin(elapsed * 3.0 + 0.6) * 0.06;
      }
    },
  };
}
