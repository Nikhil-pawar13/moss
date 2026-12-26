import { useEffect, useRef, useState } from 'react';
import { ensureContrastAccent } from '@/lib/color';
import { startVisualizer, stopVisualizer } from '@/lib/ipc';
import type { VisualizerFrame, VisualizerMode } from '@/types/music';

interface PixelVisualizerProps {
  active: boolean;
  isPlaying: boolean;
  mode: VisualizerMode;
  accentHex?: string | null;
  secondaryHex?: string | null;
}

const BAND_COUNT = 40;
const EMPTY_FRAME: VisualizerFrame = {
  bands: new Array<number>(BAND_COUNT).fill(0),
  peaks: new Array<number>(BAND_COUNT).fill(0),
  waveform: new Array<number>(64).fill(0),
};

export function PixelVisualizer({
  active,
  isPlaying,
  mode,
  accentHex,
  secondaryHex,
}: PixelVisualizerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<VisualizerFrame>(EMPTY_FRAME);
  const modeRef = useRef<VisualizerMode>(mode);
  const accentRef = useRef(ensureContrastAccent(accentHex));
  const secondaryRef = useRef(ensureContrastAccent(secondaryHex, '#FA243C'));

  const [reducedMotion, setReducedMotion] = useState(false);
  const [pageVisible, setPageVisible] = useState(
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true,
  );

  modeRef.current = mode;
  accentRef.current = ensureContrastAccent(accentHex);
  secondaryRef.current = ensureContrastAccent(secondaryHex, '#FA243C');

  useEffect(() => {
    const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!mq) return;
    setReducedMotion(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReducedMotion(e.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onVisibility = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const shouldStream = active && isPlaying && pageVisible && !reducedMotion;

  // Hard resource gating: subscribe to Rust FFT channel strictly while active, playing, and visible.
  useEffect(() => {
    if (!shouldStream) {
      frameRef.current = EMPTY_FRAME;
      void stopVisualizer();
      return;
    }

    let cancelled = false;
    void startVisualizer((frame) => {
      if (!cancelled) {
        frameRef.current = frame;
      }
    });

    return () => {
      cancelled = true;
      void stopVisualizer();
    };
  }, [shouldStream]);

  // DPR-aware ResizeObserver + crisp pixel-snapped Canvas 2D renderer.
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = 0;
    let height = 0;

    const resize = () => {
      const rect = container.getBoundingClientRect();
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      width = Math.max(1, Math.floor(rect.width));
      height = Math.max(1, Math.floor(rect.height));
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.imageSmoothingEnabled = false;
    };

    resize();
    const observer = new ResizeObserver(resize);
    observer.observe(container);

    const drawGrid = () => {
      ctx.strokeStyle = 'rgba(242, 240, 236, 0.05)';
      ctx.lineWidth = 1;
      for (let x = 0; x < width; x += 16) {
        ctx.beginPath();
        ctx.moveTo(x + 0.5, 0);
        ctx.lineTo(x + 0.5, height);
        ctx.stroke();
      }
      for (let y = 0; y < height; y += 16) {
        ctx.beginPath();
        ctx.moveTo(0, y + 0.5);
        ctx.lineTo(width, y + 0.5);
        ctx.stroke();
      }
    };

    const drawBars = (frame: VisualizerFrame) => {
      const bands = frame.bands;
      const peaks = frame.peaks;
      const count = bands.length || BAND_COUNT;
      const gap = 3;
      const padX = 12;
      const padY = 12;
      const usableW = Math.max(1, width - padX * 2);
      const usableH = Math.max(1, height - padY * 2);
      const barW = Math.max(2, Math.floor((usableW - gap * (count - 1)) / count));
      const totalW = count * barW + (count - 1) * gap;
      const startX = Math.floor((width - totalW) / 2);
      const segH = 4;
      const segGap = 2;
      const maxSegs = Math.max(1, Math.floor(usableH / (segH + segGap)));

      for (let i = 0; i < count; i += 1) {
        const value = Math.min(1, Math.max(0, bands[i] ?? 0));
        const peak = Math.min(1, Math.max(0, peaks[i] ?? 0));
        const activeSegs = Math.round(value * maxSegs);
        const x = startX + i * (barW + gap);

        for (let s = 0; s < activeSegs; s += 1) {
          const y = height - padY - (s + 1) * segH - s * segGap;
          ctx.fillStyle = s >= maxSegs * 0.78 ? secondaryRef.current : accentRef.current;
          ctx.globalAlpha = 0.35 + 0.65 * ((s + 1) / maxSegs);
          ctx.fillRect(x, y, barW, segH);
        }

        if (peak > 0.02) {
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = '#F2F0EC';
          const peakSeg = Math.min(maxSegs - 1, Math.max(0, Math.round(peak * maxSegs) - 1));
          const py = height - padY - (peakSeg + 1) * segH - peakSeg * segGap;
          ctx.fillRect(x, py, barW, 2);
        }
      }
      ctx.globalAlpha = 1;
    };

    const drawWave = (frame: VisualizerFrame) => {
      const wave = frame.waveform;
      const count = wave.length || 64;
      const midY = Math.floor(height / 2);
      const amp = Math.floor(height * 0.38);
      const stepX = (width - 24) / Math.max(1, count - 1);

      // Center zero-line reticle
      ctx.fillStyle = 'rgba(242, 240, 236, 0.14)';
      ctx.fillRect(12, midY, width - 24, 1);

      ctx.fillStyle = accentRef.current;
      for (let i = 0; i < count; i += 1) {
        const sample = Math.min(1, Math.max(-1, wave[i] ?? 0));
        const x = Math.round(12 + i * stepX);
        const y = Math.round(midY - sample * amp);
        ctx.fillRect(x, y - 1, Math.max(2, Math.floor(stepX)), 3);

        if (i < count - 1) {
          const nextSample = Math.min(1, Math.max(-1, wave[i + 1] ?? 0));
          const nextY = Math.round(midY - nextSample * amp);
          const minY = Math.min(y, nextY);
          const span = Math.max(1, Math.abs(nextY - y));
          ctx.fillRect(x + Math.max(1, Math.floor(stepX) - 1), minY, 2, span);
        }
      }
    };

    const drawMatrix = (frame: VisualizerFrame) => {
      const bands = frame.bands;
      const cols = bands.length || BAND_COUNT;
      const cellGap = 3;
      const padX = 12;
      const padY = 12;
      const cellW = Math.max(3, Math.floor((width - padX * 2 - cellGap * (cols - 1)) / cols));
      const rows = Math.max(4, Math.floor((height - padY * 2) / (cellW + cellGap)));
      const totalW = cols * cellW + (cols - 1) * cellGap;
      const totalH = rows * cellW + (rows - 1) * cellGap;
      const startX = Math.floor((width - totalW) / 2);
      const startY = Math.floor((height - totalH) / 2);

      for (let c = 0; c < cols; c += 1) {
        const activeRows = Math.round(Math.min(1, Math.max(0, bands[c] ?? 0)) * rows);
        const x = startX + c * (cellW + cellGap);
        for (let r = 0; r < rows; r += 1) {
          const y = startY + (rows - 1 - r) * (cellW + cellGap);
          if (r < activeRows) {
            ctx.fillStyle = r >= rows * 0.75 ? secondaryRef.current : accentRef.current;
            ctx.globalAlpha = 0.5 + 0.5 * ((r + 1) / rows);
          } else {
            ctx.fillStyle = '#2A2A33';
            ctx.globalAlpha = 0.35;
          }
          ctx.fillRect(x, y, cellW, cellW);
        }
      }
      ctx.globalAlpha = 1;
    };

    const render = () => {
      ctx.clearRect(0, 0, width, height);
      drawGrid();
      const frame = frameRef.current;
      if (modeRef.current === 'wave') {
        drawWave(frame);
      } else if (modeRef.current === 'matrix') {
        drawMatrix(frame);
      } else {
        drawBars(frame);
      }
    };

    if (reducedMotion) {
      render();
      return () => observer.disconnect();
    }

    let rafId = 0;
    const loop = () => {
      render();
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
      observer.disconnect();
    };
  }, [reducedMotion]);

  return (
    <div
      ref={containerRef}
      className="pixel-reticle relative h-32 w-full border border-[var(--border-subtle)] bg-[#0A0A0C]/80"
      style={{ ['--reticle-color' as string]: accentRef.current }}
    >
      <canvas ref={canvasRef} className="block h-full w-full" aria-label={`Audio visualizer (${mode})`} />
      <div className="pointer-events-none absolute right-2.5 top-1.5 font-pixel text-[9px] uppercase text-[var(--text-muted)]">
        {reducedMotion ? 'VIZ // REDUCED MOTION' : `VIZ // ${mode}`}
      </div>
    </div>
  );
}
