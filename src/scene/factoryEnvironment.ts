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
  addPanel(16, 1.4, 0xf8fafc, 4.8, [0, 6.5, -3.2], [Math.PI / 2, 0, 0]);
  addPanel(16, 1.4, 0xe0f2fe, 4.6, [0, 6.5, 3.2], [Math.PI / 2, 0, 0]);
  addPanel(14, 0.55, 0x38bdf8, 3.4, [0, 6.65, 0], [Math.PI / 2, 0, 0]);

  // Industrial skylight cool rim strip
  addPanel(16, 2.2, 0x93c5fd, 2.4, [0, 3.4, -12], [0, 0, 0]);
  addPanel(16, 2.0, 0xe2e8f0, 2.2, [0, 3.4, 12], [0, Math.PI, 0]);

  // Warm workcell tungsten accent bounce on robot side + cyan QA bounce on opposite side
  addPanel(8, 2.5, 0xfbbf24, 1.9, [-12, 2.6, 0], [0, Math.PI / 2, 0]);
  addPanel(8, 2.5, 0x22d3ee, 2.3, [12, 2.6, 0], [0, -Math.PI / 2, 0]);

  // Subtle industrial floor bounce
  addPanel(16, 16, 0x1e293b, 0.85, [0, -6, 0], [-Math.PI / 2, 0, 0]);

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
 * with metric CAD grid, OSHA yellow/black safety perimeter around the 6-axis robot cell,
 * and emerald AGV logistics corridor stripes.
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

  if (ctx) {
    if (thermalMode) {
      // Cold epoxy floor baseline in FLIR Ironbow (~26°C deep indigo)
      ctx.fillStyle = '#090621';
      ctx.fillRect(0, 0, size, size);

      // Subtle thermal coordinate grid
      ctx.strokeStyle = 'rgba(90, 44, 155, 0.25)';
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

      // Faint warm thermal bloom under robot base & spindle bay
      const grad = ctx.createRadialGradient(size * 0.44, size * 0.48, 12, size * 0.44, size * 0.48, 220);
      grad.addColorStop(0, 'rgba(181, 38, 104, 0.55)');
      grad.addColorStop(0.5, 'rgba(72, 12, 108, 0.28)');
      grad.addColorStop(1, 'rgba(9, 6, 33, 0)');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, size, size);
    } else {
      ctx.fillStyle = isLightTheme ? '#cfd8e3' : '#0b1019';
      ctx.fillRect(0, 0, size, size);

      // Minor metric grid (every 32px)
      ctx.strokeStyle = isLightTheme
        ? 'rgba(15, 23, 42, 0.08)'
        : 'rgba(148, 163, 184, 0.08)';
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

      // Major CAD bay grid (every 128px)
      ctx.strokeStyle = isLightTheme
        ? 'rgba(8, 145, 178, 0.22)'
        : 'rgba(34, 211, 238, 0.16)';
      ctx.lineWidth = 1.5;
      for (let i = 0; i <= size; i += 128) {
        ctx.beginPath();
        ctx.moveTo(i, 0);
        ctx.lineTo(i, size);
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(0, i);
        ctx.lineTo(size, i);
        ctx.stroke();
      }

      // OSHA Robot Cell Safety Hazard Zone Box (centered around world (0,0))
      const cellX = size * 0.34;
      const cellY = size * 0.34;
      const cellW = size * 0.32;
      const cellH = size * 0.32;

      ctx.fillStyle = isLightTheme
        ? 'rgba(245, 158, 11, 0.06)'
        : 'rgba(245, 158, 11, 0.05)';
      ctx.fillRect(cellX, cellY, cellW, cellH);

      // Yellow/black striped border
      ctx.save();
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 8;
      ctx.strokeRect(cellX, cellY, cellW, cellH);
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 8;
      ctx.setLineDash([14, 14]);
      ctx.strokeRect(cellX, cellY, cellW, cellH);
      ctx.restore();

      // AGV Corridor Logistics Lane (foreground +Z aisle)
      const laneY = size * 0.72;
      ctx.fillStyle = isLightTheme
        ? 'rgba(16, 185, 129, 0.08)'
        : 'rgba(16, 185, 129, 0.07)';
      ctx.fillRect(size * 0.08, laneY, size * 0.84, size * 0.14);

      ctx.strokeStyle = isLightTheme ? '#059669' : '#10b981';
      ctx.lineWidth = 4;
      ctx.strokeRect(size * 0.08, laneY, size * 0.84, size * 0.14);

      // AGV center dashed guidance path
      ctx.save();
      ctx.strokeStyle = isLightTheme
        ? 'rgba(5, 150, 105, 0.65)'
        : 'rgba(52, 211, 153, 0.55)';
      ctx.lineWidth = 3;
      ctx.setLineDash([18, 16]);
      ctx.beginPath();
      ctx.moveTo(size * 0.1, laneY + size * 0.07);
      ctx.lineTo(size * 0.9, laneY + size * 0.07);
      ctx.stroke();
      ctx.restore();

      // Floor industrial stencil markings
      ctx.fillStyle = isLightTheme
        ? 'rgba(15, 23, 42, 0.45)'
        : 'rgba(148, 163, 184, 0.45)';
      ctx.font = '700 22px "JetBrains Mono", monospace';
      ctx.fillText('CELL-04 // KR-60 ROBOT SAFETY ZONE', cellX + 12, cellY - 12);
      ctx.fillStyle = isLightTheme
        ? 'rgba(5, 150, 105, 0.72)'
        : 'rgba(52, 211, 153, 0.65)';
      ctx.fillText('AGV AUTONOMOUS LOGISTICS CORRIDOR >>', size * 0.1, laneY - 10);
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
    ctx.fillStyle = '#070d17';
    ctx.fillRect(0, 0, 1024, 160);
    ctx.strokeStyle = '#06b6d4';
    ctx.lineWidth = 5;
    ctx.strokeRect(4, 4, 1016, 152);

    ctx.fillStyle = '#22d3ee';
    ctx.font = '700 44px "JetBrains Mono", monospace';
    ctx.fillText('AEROFORGE HCM-FAB-04 // SMART CELL KR-60', 34, 76);

    ctx.fillStyle = '#f59e0b';
    ctx.font = '600 28px "JetBrains Mono", monospace';
    ctx.fillText('OPC-UA 250Hz  |  ISO 10816 VIBRATION AI  |  LASER QA ARCH', 34, 126);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}
