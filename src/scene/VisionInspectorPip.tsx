import { useEffect, useRef } from 'react';
import type { VisionInspectionFrame } from '../engines/factoryLiveSimulation';
import type { Lang } from '../types/factory';
import {
  clampFrameDelta,
  shouldRunRafLoop,
  subscribeReducedMotion,
} from '../utils/studioMotion';

interface VisionInspectorPipProps {
  open: boolean;
  frame: VisionInspectionFrame;
  lang: Lang;
  passedCount: number;
  rejectedCount: number;
  onInjectDefect: () => void;
  onClose: () => void;
}

export function VisionInspectorPip({
  open,
  frame,
  lang,
  passedCount,
  rejectedCount,
  onInjectDefect,
  onClose,
}: VisionInspectorPipProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const frameRef = useRef(frame);
  frameRef.current = frame;

  useEffect(() => {
    if (!open) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = 224;
    const h = 114;
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    let rafId = 0;
    let timerId: ReturnType<typeof setTimeout> | null = null;
    let phase = 0;
    let lastTime = performance.now();
    let isVisible = true;
    let reducedMotion = false;
    let disposed = false;

    const unsubReduced = subscribeReducedMotion((reduced) => {
      reducedMotion = reduced;
    });

    const scheduleNext = () => {
      if (disposed || !shouldRunRafLoop({ isVisible, isDocumentHidden: document.hidden })) {
        return;
      }
      if (timerId !== null || rafId !== 0) return;
      // Paced 120ms optical feed update so 2D PIP never starves WebGL or main thread
      timerId = setTimeout(() => {
        timerId = null;
        if (!disposed && shouldRunRafLoop({ isVisible, isDocumentHidden: document.hidden })) {
          rafId = requestAnimationFrame(renderFrame);
        }
      }, 120);
    };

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
      ctx.fillStyle = '#0e1116';
      ctx.fillRect(0, 0, w, h);

      // Optical calibration grid
      ctx.strokeStyle = 'rgba(245, 158, 11, 0.11)';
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

      // Conveyor roller strip
      ctx.fillStyle = 'rgba(38, 44, 56, 0.5)';
      ctx.fillRect(0, 18, w, 78);

      // Precision-milled aerospace turbine bracket silhouette in FOV
      const driftX = isScanning ? (f.scanProgress01 - 0.5) * 44 : Math.sin(phase * 0.4) * 2;
      const cx = w * 0.5 + driftX;
      const cy = h * 0.52;

      ctx.save();
      ctx.translate(cx, cy);

      ctx.fillStyle = '#6c7685';
      ctx.strokeStyle = '#d8dee8';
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

      ctx.fillStyle = '#1e222b';
      ctx.fillRect(-38, -14, 24, 28);
      ctx.fillRect(14, -14, 24, 28);

      ctx.beginPath();
      ctx.arc(0, 0, 11, 0, Math.PI * 2);
      ctx.fillStyle = '#111318';
      ctx.fill();
      ctx.strokeStyle = '#9aa3b2';
      ctx.lineWidth = 1.4;
      ctx.stroke();

      ctx.fillStyle = '#0a0c10';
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
      }

      ctx.restore();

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

      if (!isScanning) {
        const bx = f.bbox.x * w + driftX * 0.5;
        const by = f.bbox.y * h;
        const bw = f.bbox.w * w;
        const bh = f.bbox.h * h;

        ctx.save();
        ctx.strokeStyle = isDefect ? '#ef4444' : '#10b981';
        ctx.lineWidth = 1.8;
        ctx.strokeRect(bx, by, bw, bh);

        ctx.fillStyle = isDefect ? 'rgba(185, 28, 28, 0.94)' : 'rgba(4, 120, 87, 0.94)';
        const tagText = isDefect
          ? `MICRO-CRACK ${f.confidencePct.toFixed(1)}%`
          : `PASS ${f.confidencePct.toFixed(1)}%`;
        ctx.font = '700 9px ui-monospace, Consolas, monospace';
        const tw = ctx.measureText(tagText).width + 8;
        ctx.fillRect(bx, Math.max(4, by - 14), tw, 13);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(tagText, bx + 4, Math.max(13, by - 4));
        ctx.restore();
      }

      ctx.fillStyle = '#d1d5db';
      ctx.font = '600 8px ui-monospace, Consolas, monospace';
      ctx.fillText('GIGE-CAM-04 | 120 FPS', 7, 12);
      ctx.fillStyle = isDefect ? '#fca5a5' : '#6ee7b7';
      ctx.fillText(f.serial, 7, h - 6);
      ctx.fillStyle = '#9ca3af';
      ctx.textAlign = 'right';
      ctx.fillText(f.pistonArmed ? 'EJECT ARMED' : 'EXP 420us', w - 7, h - 6);
      ctx.textAlign = 'left';

      scheduleNext();
    };

    const syncLoop = () => {
      if (disposed) return;
      if (shouldRunRafLoop({ isVisible, isDocumentHidden: document.hidden })) {
        if (rafId === 0 && timerId === null) {
          lastTime = performance.now();
          rafId = requestAnimationFrame(renderFrame);
        }
      } else {
        if (rafId !== 0) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
        if (timerId !== null) {
          clearTimeout(timerId);
          timerId = null;
        }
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

    document.addEventListener('visibilitychange', syncLoop);
    syncLoop();

    return () => {
      disposed = true;
      if (rafId !== 0) cancelAnimationFrame(rafId);
      if (timerId !== null) clearTimeout(timerId);
      document.removeEventListener('visibilitychange', syncLoop);
      io?.disconnect();
      unsubReduced();
    };
  }, [open]);

  if (!open) return null;

  const isDefect = frame.verdict === 'DEFECT';

  return (
    <div
      data-testid="vision-inspector-pip"
      className={`absolute bottom-12 right-2.5 z-20 overflow-hidden rounded-[5px] border shadow-[0_8px_24px_rgba(0,0,0,0.55)] ${
        isDefect
          ? 'border-[#ef4444]/85 bg-[#1b1013]/96'
          : 'border-[#f59e0b]/45 bg-[#14171d]/96'
      }`}
    >
      <div className="flex items-center justify-between gap-2 border-b border-white/10 px-2 py-1 font-mono-tech text-[9px]">
        <div className="flex items-center gap-1.5">
          <span
            className={`h-1.5 w-1.5 rounded-full ${
              isDefect ? 'bg-[#ef4444]' : 'bg-[#10b981]'
            }`}
          />
          <span className="font-bold tracking-wider text-[#f4f6f9]">
            OPTICAL QA CAM
          </span>
        </div>
        <div className="flex items-center gap-1.5">
          <span
            data-testid="vision-pip-verdict"
            className={`rounded-[2px] px-1 py-0.5 text-[8px] font-bold uppercase ${
              isDefect
                ? 'bg-[#dc2626] text-white'
                : frame.verdict === 'SCANNING'
                  ? 'bg-[#d97706] text-[#111317]'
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
            data-testid="vision-pip-close-btn"
            onClick={onClose}
            aria-label="Close Vision HUD"
            className="rounded-[2px] border border-white/15 px-1.5 text-[9px] text-[#c2c9d6] hover:border-white/40 hover:text-white cursor-pointer"
          >
            x
          </button>
        </div>
      </div>

      <div className="p-1.5">
        <canvas
          ref={canvasRef}
          className="block h-[96px] w-[196px] rounded-[3px] border border-white/10"
          aria-label="Live AI Optical Vision Inspection Camera Feed"
        />

        <div className="mt-1.5 flex items-center justify-between gap-1.5 font-mono-tech text-[8.5px]">
          <span className="text-[#c2c9d6]">
            <strong className="text-[#34d399]">{passedCount}</strong> OK ·{' '}
            <strong className="text-[#f87171]">{rejectedCount}</strong> REJ
          </span>
          <button
            type="button"
            data-testid="pip-inject-defect-btn"
            onClick={onInjectDefect}
            className="shrink-0 rounded-[3px] border border-[#f59e0b]/70 bg-[#f59e0b]/15 px-1.5 py-0.5 font-bold uppercase text-[#fbbf24] transition-colors hover:bg-[#f59e0b] hover:text-[#111317] cursor-pointer"
          >
            {lang === 'vi' ? '+ Phôi Lỗi' : '+ Defect'}
          </button>
        </div>
      </div>
    </div>
  );
}
