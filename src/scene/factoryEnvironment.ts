import * as THREE from 'three';

export type BayLightingMode = 'halogen' | 'daylight' | 'thermal';

/**
 * Procedurally paints a crisp architectural brushed-epoxy smart-factory floor marking texture
 * aligned 1:1 to our 18m x 14m floor geometry:
 *  - World X in [-9, +9] -> canvas X in [0, size]
 *  - World Z in [-7, +7] -> canvas Y in [0, size]
 * Pairs Warm Graphite-Charcoal epoxy with KUKA Safety-Amber bay markings & recessed AGV tracks.
 */
export function createFactoryFloorTexture(
  lightingMode: BayLightingMode,
  anisotropy = 1,
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const wxToPx = (wx: number) => ((wx + 9) / 18) * size;
  const wzToPy = (wz: number) => ((wz + 7) / 14) * size;

  if (ctx) {
    if (lightingMode === 'thermal') {
      // Calibrated cold epoxy floor baseline in FLIR Ironbow (~26C deep indigo)
      ctx.fillStyle = '#09061e';
      ctx.fillRect(0, 0, size, size);

      ctx.strokeStyle = 'rgba(109, 40, 217, 0.28)';
      ctx.lineWidth = 1;
      for (let i = 0; i <= size; i += 32) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(size, i);
        ctx.stroke();
      }

      // Warm thermal floor bloom beneath CNC Machining Bay & KR-60 Robot
      const cncX = wxToPx(-1.15);
      const cncY = wzToPy(-0.98);
      const gradCnc = ctx.createRadialGradient(cncX, cncY, 16, cncX, cncY, 185);
      gradCnc.addColorStop(0, 'rgba(250, 204, 21, 0.72)');
      gradCnc.addColorStop(0.32, 'rgba(234, 106, 31, 0.56)');
      gradCnc.addColorStop(0.68, 'rgba(159, 31, 99, 0.28)');
      gradCnc.addColorStop(1, 'rgba(9, 6, 30, 0)');
      ctx.fillStyle = gradCnc;
      ctx.fillRect(0, 0, size, size);

      const robX = wxToPx(0);
      const robY = wzToPy(0);
      const gradRob = ctx.createRadialGradient(robX, robY, 12, robX, robY, 138);
      gradRob.addColorStop(0, 'rgba(190, 42, 110, 0.48)');
      gradRob.addColorStop(1, 'rgba(9, 6, 30, 0)');
      ctx.fillStyle = gradRob;
      ctx.fillRect(0, 0, size, size);
    } else {
      const isDaylight = lightingMode === 'daylight';
      // Brushed epoxy-aggregate smart-fab slab base (Warm Graphite vs Daylight Slate-Aggregate)
      ctx.fillStyle = isDaylight ? '#4d535c' : '#26282e';
      ctx.fillRect(0, 0, size, size);

      // Subtle architectural concrete expansion slab grid (2.0m bays)
      ctx.strokeStyle = isDaylight
        ? 'rgba(30, 34, 40, 0.28)'
        : 'rgba(12, 13, 16, 0.46)';
      ctx.lineWidth = 2;
      for (let wx = -8; wx <= 8; wx += 2) {
        const px = wxToPx(wx);
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, size);
        ctx.stroke();
      }
      for (let wz = -6; wz <= 6; wz += 2) {
        const py = wzToPy(wz);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(size, py);
        ctx.stroke();
      }

      // Fine troweled aggregate micro-speckle (deterministic stride)
      ctx.fillStyle = isDaylight ? 'rgba(255,255,255,0.06)' : 'rgba(255,244,225,0.04)';
      for (let i = 0; i < 950; i += 1) {
        const sx = ((i * 397) % size);
        const sy = ((i * 613 + 71) % size);
        ctx.fillRect(sx, sy, 2, 2);
      }

      // Warm overhead high-bay soft light pools painted onto epoxy floor for grounded realism
      const pools: Array<[number, number, number, string]> = [
        [-1.1, -0.9, 170, isDaylight ? 'rgba(255,255,255,0.12)' : 'rgba(255,222,175,0.14)'],
        [0.2, 0.25, 165, isDaylight ? 'rgba(255,255,255,0.10)' : 'rgba(255,214,158,0.13)'],
        [2.3, 1.38, 135, isDaylight ? 'rgba(220,255,240,0.09)' : 'rgba(16,185,129,0.08)'],
      ];
      for (const [pxW, pzW, rad, col] of pools) {
        const cx = wxToPx(pxW);
        const cy = wzToPy(pzW);
        const g = ctx.createRadialGradient(cx, cy, 8, cx, cy, rad);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.fillStyle = g;
        ctx.fillRect(cx - rad, cy - rad, rad * 2, rad * 2);
      }

      // OSHA Robot & CNC Cell Safety Hazard Zone Box (X in [-2.9, +2.0], Z in [-2.55, +0.85])
      const cellX = wxToPx(-2.9);
      const cellY = wzToPy(-2.55);
      const cellW = wxToPx(2.0) - cellX;
      const cellH = wzToPy(0.85) - cellY;

      ctx.fillStyle = isDaylight ? 'rgba(245, 158, 11, 0.08)' : 'rgba(245, 158, 11, 0.07)';
      ctx.fillRect(cellX, cellY, cellW, cellH);

      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 7;
      ctx.strokeRect(cellX, cellY, cellW, cellH);
      ctx.strokeStyle = '#181a1f';
      ctx.lineWidth = 7;
      ctx.setLineDash([14, 14]);
      ctx.strokeRect(cellX, cellY, cellW, cellH);
      ctx.restore();

      // Scrap Reject Zone Red/Amber Box around (3.10, 0.04)
      const scrapX = wxToPx(2.55);
      const scrapY = wzToPy(-0.45);
      const scrapW = wxToPx(3.65) - scrapX;
      const scrapH = wzToPy(0.65) - scrapY;
      ctx.fillStyle = 'rgba(220, 38, 38, 0.11)';
      ctx.fillRect(scrapX, scrapY, scrapW, scrapH);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.8)';
      ctx.lineWidth = 3;
      ctx.strokeRect(scrapX, scrapY, scrapW, scrapH);

      // AGV A* Autonomous Logistics Apron (X in [-6.0, +6.0], Z in [2.25, 6.25])
      const agvX = wxToPx(-6.0);
      const agvY = wzToPy(2.25);
      const agvW = wxToPx(6.0) - agvX;
      const agvH = wzToPy(6.25) - agvY;

      ctx.fillStyle = isDaylight ? 'rgba(34, 42, 48, 0.14)' : 'rgba(20, 24, 30, 0.36)';
      ctx.fillRect(agvX, agvY, agvW, agvH);

      // Recessed brushed-steel magnetic guide tracks inside AGV corridor
      ctx.strokeStyle = isDaylight ? 'rgba(245, 158, 11, 0.32)' : 'rgba(245, 158, 11, 0.24)';
      ctx.lineWidth = 2;
      for (const rz of [3.0, 4.25, 5.5]) {
        const py = wzToPy(rz);
        ctx.beginPath();
        ctx.moveTo(agvX + 14, py);
        ctx.lineTo(agvX + agvW - 14, py);
        ctx.stroke();
      }

      // Crisp 0.5m A* navigation cell hairlines
      ctx.strokeStyle = isDaylight
        ? 'rgba(255, 255, 255, 0.12)'
        : 'rgba(148, 163, 184, 0.11)';
      ctx.lineWidth = 1;
      for (let c = 0; c <= 24; c += 1) {
        const px = wxToPx(-6.0 + c * 0.5);
        ctx.beginPath();
        ctx.moveTo(px, agvY);
        ctx.lineTo(px, agvY + agvH);
        ctx.stroke();
      }
      for (let r = 0; r <= 8; r += 1) {
        const py = wzToPy(2.25 + r * 0.5);
        ctx.beginPath();
        ctx.moveTo(agvX, py);
        ctx.lineTo(agvX + agvW, py);
        ctx.stroke();
      }

      // AGV Apron Safety-Amber & Emerald Perimeter Border
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 4;
      ctx.strokeRect(agvX, agvY, agvW, agvH);

      // Clean industrial floor stencils
      ctx.fillStyle = isDaylight
        ? 'rgba(241, 245, 249, 0.85)'
        : 'rgba(245, 194, 107, 0.78)';
      ctx.font = '700 17px ui-monospace, Consolas, monospace';
      ctx.fillText('BAY-04 // CNC-5X + KR-60 LASER WELD CELL', cellX + 8, cellY - 10);

      ctx.fillStyle = 'rgba(248, 113, 113, 0.88)';
      ctx.font = '700 13px ui-monospace, Consolas, monospace';
      ctx.fillText('SCRAP', scrapX + 10, scrapY - 8);

      ctx.fillStyle = isDaylight
        ? 'rgba(241, 245, 249, 0.85)'
        : 'rgba(148, 226, 200, 0.78)';
      ctx.font = '700 16px ui-monospace, Consolas, monospace';
      ctx.fillText('AGV MAGNETIC TRACK APRON [A* 24x8 GRID] >>', agvX + 8, agvY - 9);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Overhead gantry industrial LED SCADA telemetry board texture (Warm Graphite + KUKA Amber).
 */
export function createGantryBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#141519';
    ctx.fillRect(0, 0, 1024, 160);
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = 6;
    ctx.strokeRect(4, 4, 1016, 152);

    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(16, 20, 10, 120);

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 40px ui-monospace, Consolas, monospace';
    ctx.fillText('AEROFORGE HCM-FAB-04 // BAY-A', 44, 74);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '600 25px ui-monospace, Consolas, monospace';
    ctx.fillText('KR-60 6-AXIS LASER WELD  |  5X CNC TRUNNION  |  OPTICAL QA  |  AGV A*', 44, 124);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural OSHA Yellow/Black diagonal hazard-stripe industrial safety pallet crate texture.
 */
export function createHazardCrateTexture(anisotropy = 1): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, size, size);

    ctx.fillStyle = '#16181d';
    const stripeW = 28;
    for (let i = -size; i < size * 2; i += stripeW * 2) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i + stripeW, 0);
      ctx.lineTo(i + stripeW - size, size);
      ctx.lineTo(i - size, size);
      ctx.closePath();
      ctx.fill();
    }

    ctx.fillStyle = '#14161b';
    ctx.fillRect(26, 76, size - 52, 104);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.strokeRect(26, 76, size - 52, 104);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '700 24px ui-monospace, Consolas, monospace';
    ctx.textAlign = 'center';
    ctx.fillText('AGV BLOCK', size / 2, 118);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 18px ui-monospace, Consolas, monospace';
    ctx.fillText('CAUTION PALLET', size / 2, 152);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = anisotropy;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural soft radial alpha puff texture for overheat smoke plumes.
 */
export function createSmokeParticleTexture(): THREE.CanvasTexture {
  const size = 64;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 2, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(210, 218, 230, 0.92)');
    grad.addColorStop(0.45, 'rgba(90, 98, 112, 0.55)');
    grad.addColorStop(1, 'rgba(20, 24, 32, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

/**
 * Soft contact-shadow disc texture for grounding machinery & AGVs onto the epoxy bay slab (Rule 4).
 */
export function createContactShadowTexture(): THREE.CanvasTexture {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const grad = ctx.createRadialGradient(size / 2, size / 2, 4, size / 2, size / 2, size / 2);
    grad.addColorStop(0, 'rgba(6, 7, 10, 0.72)');
    grad.addColorStop(0.55, 'rgba(6, 7, 10, 0.34)');
    grad.addColorStop(1, 'rgba(6, 7, 10, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}
