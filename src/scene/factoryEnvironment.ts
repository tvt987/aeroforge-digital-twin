import * as THREE from 'three';

/**
 * Generates a procedural NVIDIA Omniverse / Siemens Xcelerator grade industrial bay
 * HDRI environment map via PMREMGenerator.fromScene().
 * Features overhead high-bay LED truss light strips, cyan telemetry rim louvers,
 * and warm robotic workcell fill panels for crisp metallic reflections.
 */
export function createIndustrialBayEnvironment(
  renderer: THREE.WebGLRenderer,
): THREE.Texture {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();

  const envScene = new THREE.Scene();
  envScene.background = new THREE.Color(0x060b14);

  const bayGeo = new THREE.BoxGeometry(28, 14, 28);
  const bayMat = new THREE.MeshBasicMaterial({
    color: 0x0b1322,
    side: THREE.BackSide,
  });
  envScene.add(new THREE.Mesh(bayGeo, bayMat));

  const addPanel = (
    w: number,
    h: number,
    colorHex: number,
    intensity: number,
    pos: [number, number, number],
    rot: [number, number, number],
  ) => {
    const mat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(colorHex).multiplyScalar(intensity),
      side: THREE.DoubleSide,
    });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), mat);
    mesh.position.set(pos[0], pos[1], pos[2]);
    mesh.rotation.set(rot[0], rot[1], rot[2]);
    envScene.add(mesh);
  };

  // High-bay twin LED linear trusses overhead
  addPanel(16, 1.4, 0xf8fafc, 5.2, [0, 6.5, -3.2], [Math.PI / 2, 0, 0]);
  addPanel(16, 1.4, 0xe0f2fe, 4.9, [0, 6.5, 3.2], [Math.PI / 2, 0, 0]);
  addPanel(14, 0.55, 0x38bdf8, 3.8, [0, 6.65, 0], [Math.PI / 2, 0, 0]);

  // Industrial skylight cool rim strip
  addPanel(16, 2.2, 0x93c5fd, 2.6, [0, 3.4, -12], [0, 0, 0]);
  addPanel(16, 2.0, 0xe2e8f0, 2.4, [0, 3.4, 12], [0, Math.PI, 0]);

  // Warm workcell tungsten accent bounce on CNC/robot side + cyan QA bounce on opposite side
  addPanel(8, 2.6, 0xfbbf24, 2.2, [-12, 2.6, 0], [0, Math.PI / 2, 0]);
  addPanel(8, 2.6, 0x22d3ee, 2.5, [12, 2.6, 0], [0, -Math.PI / 2, 0]);

  // Subtle industrial floor bounce
  addPanel(16, 16, 0x1e293b, 0.9, [0, -6, 0], [-Math.PI / 2, 0, 0]);

  const rt = pmrem.fromScene(envScene, 0.036);
  const texture = rt.texture;

  envScene.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material.dispose();
      }
    }
  });
  pmrem.dispose();

  return texture;
}

/**
 * Procedurally paints a crisp industrial epoxy smart-factory floor CanvasTexture
 * aligned 1:1 to our 18m x 14m floor geometry:
 *  - World X in [-9, +9] -> canvas X in [0, size]
 *  - World Z in [-7, +7] -> canvas Y in [0, size]
 */
export function createFactoryFloorTexture(
  isLightTheme: boolean,
  thermalMode: boolean,
): THREE.CanvasTexture {
  const size = 1024;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const wxToPx = (wx: number) => ((wx + 9) / 18) * size;
  const wzToPy = (wz: number) => ((wz + 7) / 14) * size;

  if (ctx) {
    if (thermalMode) {
      // Cold epoxy floor baseline in FLIR Ironbow (~26°C deep indigo)
      ctx.fillStyle = '#08051c';
      ctx.fillRect(0, 0, size, size);

      // Subtle thermal coordinate grid
      ctx.strokeStyle = 'rgba(90, 44, 155, 0.28)';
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

      // Warm thermal floor reflection bloom beneath CNC Machining Bay & KR-60 Robot
      const cncX = wxToPx(-1.25);
      const cncY = wzToPy(-1.05);
      const gradCnc = ctx.createRadialGradient(cncX, cncY, 14, cncX, cncY, 165);
      gradCnc.addColorStop(0, 'rgba(234, 106, 31, 0.62)');
      gradCnc.addColorStop(0.45, 'rgba(181, 38, 104, 0.34)');
      gradCnc.addColorStop(1, 'rgba(8, 5, 28, 0)');
      ctx.fillStyle = gradCnc;
      ctx.fillRect(0, 0, size, size);

      const robX = wxToPx(0);
      const robY = wzToPy(0);
      const gradRob = ctx.createRadialGradient(robX, robY, 10, robX, robY, 130);
      gradRob.addColorStop(0, 'rgba(159, 31, 99, 0.45)');
      gradRob.addColorStop(1, 'rgba(8, 5, 28, 0)');
      ctx.fillStyle = gradRob;
      ctx.fillRect(0, 0, size, size);
    } else {
      // Precision Dark CAD Viewport floor in both Daylight CAD & Night Shift
      ctx.fillStyle = isLightTheme ? '#0d192b' : '#080d16';
      ctx.fillRect(0, 0, size, size);

      // Minor metric drafting grid (0.5m)
      ctx.strokeStyle = isLightTheme
        ? 'rgba(147, 197, 253, 0.09)'
        : 'rgba(148, 163, 184, 0.07)';
      ctx.lineWidth = 1;
      for (let wx = -9; wx <= 9; wx += 0.5) {
        const px = wxToPx(wx);
        ctx.beginPath();
        ctx.moveTo(px, 0);
        ctx.lineTo(px, size);
        ctx.stroke();
      }
      for (let wz = -7; wz <= 7; wz += 0.5) {
        const py = wzToPy(wz);
        ctx.beginPath();
        ctx.moveTo(0, py);
        ctx.lineTo(size, py);
        ctx.stroke();
      }

      // Major CAD bay grid (2.0m)
      ctx.strokeStyle = isLightTheme
        ? 'rgba(56, 189, 248, 0.22)'
        : 'rgba(34, 211, 238, 0.16)';
      ctx.lineWidth = 1.5;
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

      // OSHA Robot & CNC Cell Safety Hazard Zone Box (X in [-2.9, +2.0], Z in [-2.55, +0.85])
      const cellX = wxToPx(-2.9);
      const cellY = wzToPy(-2.55);
      const cellW = wxToPx(2.0) - cellX;
      const cellH = wzToPy(0.85) - cellY;

      ctx.fillStyle = 'rgba(245, 158, 11, 0.055)';
      ctx.fillRect(cellX, cellY, cellW, cellH);

      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 7;
      ctx.strokeRect(cellX, cellY, cellW, cellH);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 7;
      ctx.setLineDash([14, 14]);
      ctx.strokeRect(cellX, cellY, cellW, cellH);
      ctx.restore();

      // Scrap Reject Zone Red/Amber Box around (3.10, 0.04)
      const scrapX = wxToPx(2.55);
      const scrapY = wzToPy(-0.45);
      const scrapW = wxToPx(3.65) - scrapX;
      const scrapH = wzToPy(0.65) - scrapY;
      ctx.fillStyle = 'rgba(239, 68, 68, 0.09)';
      ctx.fillRect(scrapX, scrapY, scrapW, scrapH);
      ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
      ctx.lineWidth = 3;
      ctx.strokeRect(scrapX, scrapY, scrapW, scrapH);

      // AGV A* Autonomous Logistics Floor Grid (X in [-6.0, +6.0], Z in [2.25, 6.25])
      const agvX = wxToPx(-6.0);
      const agvY = wzToPy(2.25);
      const agvW = wxToPx(6.0) - agvX;
      const agvH = wzToPy(6.25) - agvY;

      ctx.fillStyle = 'rgba(16, 185, 129, 0.065)';
      ctx.fillRect(agvX, agvY, agvW, agvH);

      // Crisp 0.5m A* navigation cell hairlines inside the AGV apron
      ctx.strokeStyle = 'rgba(34, 211, 238, 0.17)';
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

      // AGV Apron Emerald Perimeter Border
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 4;
      ctx.strokeRect(agvX, agvY, agvW, agvH);

      // Floor industrial blueprint stencil markings
      ctx.fillStyle = isLightTheme
        ? 'rgba(186, 230, 253, 0.62)'
        : 'rgba(148, 163, 184, 0.48)';
      ctx.font = '700 18px "JetBrains Mono", monospace';
      ctx.fillText('CELL-04 // CNC-5X + KR-60 INTERLOCK ZONE', cellX + 8, cellY - 10);

      ctx.fillStyle = 'rgba(248, 113, 113, 0.8)';
      ctx.font = '700 13px "JetBrains Mono", monospace';
      ctx.fillText('SCRAP', scrapX + 10, scrapY - 8);

      ctx.fillStyle = 'rgba(52, 211, 153, 0.8)';
      ctx.font = '700 17px "JetBrains Mono", monospace';
      ctx.fillText('AGV AUTONOMOUS A* NAVIGATION APRON [24x8 GRID] >>', agvX + 8, agvY - 9);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Overhead gantry LED SCADA telemetry board texture.
 */
export function createGantryBannerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#060c16';
    ctx.fillRect(0, 0, 1024, 160);
    ctx.strokeStyle = '#22d3ee';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 1016, 152);

    ctx.fillStyle = '#38bdf8';
    ctx.font = '700 42px "JetBrains Mono", monospace';
    ctx.fillText('AEROFORGE HCM-FAB-04 // LIVE TWIN v5.0', 30, 74);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '600 26px "JetBrains Mono", monospace';
    ctx.fillText('5-AXIS CNC  |  KR-60 IK  |  AI VISION QA  |  A* AGV FLEET', 30, 126);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Procedural OSHA Yellow/Black diagonal hazard-stripe industrial safety pallet crate texture
 * used for interactive droppable AGV A* obstacles.
 */
export function createHazardCrateTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(0, 0, size, size);

    // Bold black diagonal OSHA caution stripes
    ctx.fillStyle = '#111827';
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

    // Center dark steel stencil plate
    ctx.fillStyle = '#0f172a';
    ctx.fillRect(26, 76, size - 52, 104);
    ctx.strokeStyle = '#fbbf24';
    ctx.lineWidth = 4;
    ctx.strokeRect(26, 76, size - 52, 104);

    ctx.fillStyle = '#fbbf24';
    ctx.font = '700 24px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    ctx.fillText('AGV BLOCK', size / 2, 118);
    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 18px "JetBrains Mono", monospace';
    ctx.fillText('CAUTION PALLET', size / 2, 152);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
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
