import { useEffect, useRef, useState } from 'react';
import type { VisionInspectionFrame } from '../engines/factoryLiveSimulation';
import type { Lang } from '../types/factory';
import {
  clampFrameDelta,
  shouldRunRafLoop,
  subscribeReducedMotion,
} from '../utils/studioMotion';

interface VisionInspectorPipProps {
  frame: VisionInspectionFrame;
  lang: Lang;
  passedCount: number;
  rejectedCount: number;
  onInjectDefect: () => void;
}

export function VisionInspectorPip({
  frame,
  lang,
  passedCount,
  rejectedCount,
  onInjectDefect,
}: VisionInspectorPipProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const [collapsed, setCollapsed] = useState(
    () => typeof window !== 'undefined' && window.innerWidth < 640,
  );

  useEffect(() => {
    if (collapsed) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 224;
    const h = 118;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let phase = 0;
    let lastTime = performance.now();
    let isVisible = true;
    let reducedMotion = false;
    let disposed = false;

    const unsubReduced = subscribeReducedMotion((reduced) => {
      reducedMotion = reduced;
    });

    const renderFrame = (nowMs: number) => {
      rafId = 0;
      if (disposed || !shouldRunRafLoop({ isVisible, isDocumentHidden: document.hidden })) {
        return;
      }
      const dt = clampFrameDelta(nowMs, lastTime, 0.05);
      lastTime = nowMs;
      phase += dt * (reducedMotion ? 0.65 : 2.7);
      const f = frameRef.current;
      const isDefect = f.verdict === 'DEFECT';
      const isScanning = f.verdict === 'SCANNING';

      // Dark infrared machine-vision optical sensor background
      ctx.fillStyle = '#050b14';
      ctx.fillRect(0, 0, w, h);

      // Subtle monochrome optical sensor scanlines + grid
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.09)';
      ctx.lineWidth = 1;
      for (let gx = 0; gx <= w; gx += 28) {
        ctx.beginPath();
        ctx.moveTo(gx, 0);
        ctx.lineTo(gx, h);
        ctx.stroke();
      }
      for (let gy = 0; gy <= h; gy += 24) {
        ctx.beginPath();
        ctx.moveTo(0, gy);
        ctx.lineTo(w, gy);
        ctx.stroke();
      }

      // Draw conveyor belt roller background shadows
      ctx.fillStyle = 'rgba(30, 41, 59, 0.42)';
      ctx.fillRect(0, 18, w, 82);

      // Precision-milled aerospace turbine bracket silhouette in FOV
      const driftX = isScanning ? (f.scanProgress01 - 0.5) * 44 : Math.sin(phase * 0.4) * 2;
      const cx = w * 0.5 + driftX;
      const cy = h * 0.52;

      ctx.save();
      ctx.translate(cx, cy);

      // Outer chamfered milled aluminum body
      ctx.fillStyle = '#64748b';
      ctx.strokeStyle = '#cbd5e1';
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(-46, -24);
      ctx.lineTo(46, -24);
      ctx.lineTo(54, -14);
      ctx.lineTo(54, 14);
      ctx.lineTo(46, 24);
      ctx.lineTo(-46, 24);
      ctx.lineTo(-54, 14);
      ctx.lineTo(-54, -14);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Machined interior weight-relief pockets
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(-38, -14, 24, 28);
      ctx.fillRect(14, -14, 24, 28);

      // Center precision turbine spindle bore
      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#0f172a';
      ctx.fill();
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Bolt-hole fiducials
      ctx.fillStyle = '#020617';
      for (const [bx, by] of [
        [-44, -16],
        [44, -16],
        [-44, 16],
        [44, 16],
      ]) {
        ctx.beginPath();
        ctx.arc(bx, by, 2.3, 0, Math.PI * 2);
        ctx.fill();
      }

      // If DEFECT, draw jagged crimson micro-crack across upper-right flange!
      if (isDefect) {
        ctx.strokeStyle = '#ff3b3b';
        ctx.lineWidth = 2.0;
        ctx.beginPath();
        ctx.moveTo(8, -18);
        ctx.lineTo(15, -9);
        ctx.lineTo(12, -2);
        ctx.lineTo(22, 6);
        ctx.lineTo(28, 12);
        ctx.stroke();

        // Glow under crack
        ctx.strokeStyle = 'rgba(239, 68, 68, 0.45)';
        ctx.lineWidth = 5;
        ctx.stroke();
      }

      ctx.restore();

      // Sweeping emerald / red optical laser sheet line
      const laserX = isScanning
        ? 14 + f.scanProgress01 * (w - 28)
        : 18 + ((Math.sin(phase * 1.1) + 1) * 0.5) * (w - 36);
      const laserColor = isDefect ? '#ef4444' : '#10b981';
      ctx.strokeStyle = laserColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(laserX, 6);
      ctx.lineTo(laserX, h - 6);
      ctx.stroke();

      // Soft laser sheet halo
      const halo = ctx.createLinearGradient(laserX - 10, 0, laserX + 10, 0);
      halo.addColorStop(0, 'rgba(16, 185, 129, 0)');
      halo.addColorStop(
        0.5,
        isDefect ? 'rgba(239, 68, 68, 0.28)' : 'rgba(16, 185, 129, 0.25)',
      );
      halo.addColorStop(1, 'rgba(16, 185, 129, 0)');
      ctx.fillStyle = halo;
      ctx.fillRect(laserX - 10, 6, 20, h - 12);

      // AI Bounding Box Overlay (Emerald PASS vs Pulsing Crimson DEFECT)
      if (!isScanning) {
        const bx = f.bbox.x * w + driftX * 0.5;
        const by = f.bbox.y * h;
        const bw = f.bbox.w * w;
        const bh = f.bbox.h * h;
        const pulse = isDefect ? 0.65 + 0.35 * Math.sin(phase * 4.5) : 0.95;

        ctx.save();
        ctx.strokeStyle = isDefect
          ? `rgba(239, 68, 68, ${pulse})`
          : 'rgba(16, 185, 129, 0.95)';
        ctx.lineWidth = isDefect ? 2.2 : 1.7;
        ctx.strokeRect(bx, by, bw, bh);

        // Corner fiducial ticks
        const tick = 7;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.moveTo(bx, by + tick);
        ctx.lineTo(bx, by);
        ctx.lineTo(bx + tick, by);
        ctx.moveTo(bx + bw - tick, by);
        ctx.lineTo(bx + bw, by);
        ctx.lineTo(bx + bw, by + tick);
        ctx.moveTo(bx, by + bh - tick);
        ctx.lineTo(bx, by + bh);
        ctx.lineTo(bx + tick, by + bh);
        ctx.moveTo(bx + bw - tick, by + bh);
        ctx.lineTo(bx + bw, by + bh);
        ctx.lineTo(bx + bw, by + bh - tick);
        ctx.stroke();

        // Tag pill above bounding box
        ctx.fillStyle = isDefect ? 'rgba(185, 28, 28, 0.92)' : 'rgba(4, 120, 87, 0.92)';
        const tagText = isDefect
          ? `MICRO-CRACK ${f.confidencePct.toFixed(1)}%`
          : `PASS ${f.confidencePct.toFixed(1)}%`;
        ctx.font = '700 9px "JetBrains Mono", monospace';
        const tw = ctx.measureText(tagText).width + 8;
        ctx.fillRect(bx, Math.max(4, by - 14), tw, 13);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(tagText, bx + 4, Math.max(13, by - 4));
        ctx.restore();
      }

      // Camera HUD corner reticle + telemetry micro-annotations
      ctx.fillStyle = 'rgba(203, 213, 225, 0.85)';
      ctx.font = '600 8px "JetBrains Mono", monospace';
      ctx.fillText('GIGE-CAM-04 · 120 FPS', 7, 12);
      ctx.fillStyle = isDefect ? '#fca5a5' : '#6ee7b7';
      ctx.fillText(f.serial, 7, h - 6);
      ctx.fillStyle = 'rgba(148, 163, 184, 0.8)';
      ctx.textAlign = 'right';
      ctx.fillText(f.pistonArmed ? 'PNEU-EJECT ARMED' : 'EXP 420us', w - 7, h - 6);
      ctx.textAlign = 'left';

      if (!disposed && shouldRunRafLoop({ isVisible, isDocumentHidden: document.hidden })) {
        rafId = requestAnimationFrame(renderFrame);
      }
    };

    const syncLoop = () => {
      if (disposed) return;
      if (shouldRunRafLoop({ isVisible, isDocumentHidden: document.hidden })) {
        if (rafId === 0) {
          lastTime = performance.now();
          rafId = requestAnimationFrame(renderFrame);
        }
      } else if (rafId !== 0) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      }
    };

    const io =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              isVisible = entries[0]?.isIntersecting ?? true;
              syncLoop();
            },
            { threshold: 0.05 },
          )
        : null;
    io?.observe(canvas);

    const onVisibilityChange = () => {
      syncLoop();
    };
    document.addEventListener('visibilitychange', onVisibilityChange);
    syncLoop();

    return () => {
      disposed = true;
      if (rafId !== 0) {
        cancelAnimationFrame(rafId);
      }
      document.removeEventListener('visibilitychange', onVisibilityChange);
      io?.disconnect();
      unsubReduced();
    };
  }, [collapsed]);

  const isDefect = frame.verdict === 'DEFECT';

  return (
    <div
      data-testid="vision-inspector-pip"
      className={`absolute bottom-2 right-2 z-20 overflow-hidden rounded-[5px] border backdrop-blur-md transition-all sm:bottom-auto sm:right-3 sm:top-13 ${
        isDefect
          ? 'border-[#ef4444]/85 bg-[#12070c]/92 shadow-[0_0_20px_rgba(239,68,68,0.28)]'
          : 'border-[#38bdf8]/45 bg-[#060e1c]/90 shadow-[0_4px_20px_rgba(0,0,0,0.45)]'
      }`}
    >
      {/* Compact Vision PIP Title Strip */}
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-2 py-1 font-mono-tech text-[9px]">
        <div className="flex items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isDefect ? 'bg-[#ef4444]' : 'bg-[#10b981]'
            }`}
          />
          <span className="font-bold tracking-wider text-[#e2e8f0]">
            AI VISION QA
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            data-testid="vision-pip-verdict"
            className={`rounded-[2px] px-1 py-0.5 text-[8px] font-bold uppercase ${
              isDefect
                ? 'bg-[#dc2626] text-white'
                : frame.verdict === 'SCANNING'
                  ? 'bg-[#0284c7] text-white'
                  : 'bg-[#047857] text-white'
            }`}
          >
            {isDefect
              ? `DEFECT ${frame.confidencePct.toFixed(1)}%`
              : frame.verdict === 'SCANNING'
                ? 'SCAN'
                : `PASS ${frame.confidencePct.toFixed(1)}%`}
          </span>
          <button
            type="button"
            onClick={() => setCollapsed((c) => !c)}
            aria-label={collapsed ? 'Expand Vision HUD' : 'Minimize Vision HUD'}
            className="rounded-[2px] border border-white/15 px-1 text-[9px] text-[#94a3b8] hover:border-white/40 hover:text-white cursor-pointer"
          >
            {collapsed ? '+' : '-'}
          </button>
        </div>
      </div>

      {!collapsed && (
        <div className="p-1.5">
          <canvas
            ref={canvasRef}
            className="block h-[88px] w-[168px] rounded-[3px] border border-white/10 sm:h-[104px] sm:w-[198px]"
            aria-label="Live AI Optical Vision Inspection Camera Feed"
          />

          <div className="mt-1.5 flex items-center justify-between gap-1.5 font-mono-tech text-[8.5px]">
            <span className="truncate text-[#cbd5e1]">
              <strong className="text-[#34d399]">{passedCount}</strong> OK ·{' '}
              <strong className="text-[#f87171]">{rejectedCount}</strong> REJ
            </span>
            <button
              type="button"
              data-testid="pip-inject-defect-btn"
              onClick={onInjectDefect}
              className="shrink-0 rounded-[3px] border border-[#f59e0b]/70 bg-[#f59e0b]/15 px-1.5 py-0.5 font-bold uppercase text-[#fbbf24] transition-colors hover:bg-[#f59e0b] hover:text-[#0f172a] cursor-pointer"
            >
              {lang === 'vi' ? '+ Phôi Lỗi' : '+ Defect'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
