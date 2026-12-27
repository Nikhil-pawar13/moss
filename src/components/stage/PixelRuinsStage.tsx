import { useEffect, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { CollapseIcon, ExpandIcon } from '@/components/icons/PixelIcons';
import { isTauriRuntime, startVisualizer, stopVisualizer } from '@/lib/ipc';
import { THEME_PRESETS } from '@/lib/themes';
import { useSettingsStore } from '@/stores/settingsStore';
import type { StageMode, VisualizerFrame } from '@/types/music';

interface PixelRuinsStageProps {
  mode: StageMode;
  onChangeMode: (mode: StageMode) => void;
  isPlaying: boolean;
  occluded: boolean;
  soloMonitor: boolean;
  onToggleSoloMonitor: () => void;
  primaryHex?: string;
  secondaryHex?: string;
}

export const STAGE_W = 320;
export const STAGE_H = 180;
export const STAGE_PAD = 6;
export const INNER_LEFT = STAGE_PAD; // 6
export const INNER_RIGHT = STAGE_W - STAGE_PAD; // 314
export const INNER_TOP = STAGE_PAD; // 6
export const INNER_BOTTOM = STAGE_H - STAGE_PAD; // 174
export const BARS_MAX_TOP = 10;
export const WAVE_CENTER_Y = 90;
export const WAVE_AMP = 74; // y = 16..164

// Strictly neutral dark charcoal/slate tones for static ruins architecture.
export const RUINS_STATIC_COLORS = {
  canvas: '#0A0A0C',
  skyDeep: '#14141A',
  outline: '#0D0D11',
  bodyBase: '#17171E',
  bodyInner: '#1F1F28',
  topEdge: '#2B2B36',
  gridDim: '#262632',
  peakCap: '#F2F0EC',
} as const;

const BAND_COUNT = 40;
const TARGET_FPS_MS = 38; // ~26 fps (restrained 24–30 fps budget)

const STAGE_MODES: readonly StageMode[] = ['ruins', 'bars', 'wave', 'matrix', 'still'];

const EMPTY_FRAME: VisualizerFrame = {
  bands: new Array<number>(BAND_COUNT).fill(0),
  peaks: new Array<number>(BAND_COUNT).fill(0),
  waveform: new Array<number>(64).fill(0),
};

interface Mote {
  x: number;
  y: number;
  speed: number;
  phase: number;
}

function createMotes(): Mote[] {
  const out: Mote[] = [];
  let seed = 1337;
  const next = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  for (let i = 0; i < 42; i += 1) {
    out.push({
      x: Math.floor(next() * STAGE_W),
      y: next() * STAGE_H,
      speed: 0.14 + next() * 0.28,
      phase: next() * Math.PI * 2,
    });
  }
  return out;
}

// Monolith silhouettes anchored straight to the bottom edge y = 180 (zero bottom anchor strip).
const MONOLITHS: ReadonlyArray<{ x: number; w: number; h: number; arch?: boolean }> = [
  { x: 0, w: 30, h: 78 },
  { x: 26, w: 22, h: 108 },
  { x: 46, w: 18, h: 66 },
  { x: 64, w: 36, h: 98, arch: true },
  { x: 96, w: 18, h: 58 },
  { x: 112, w: 26, h: 86 },
  { x: 182, w: 28, h: 92 },
  { x: 206, w: 20, h: 68 },
  { x: 224, w: 38, h: 114, arch: true },
  { x: 260, w: 18, h: 72 },
  { x: 276, w: 26, h: 100 },
  { x: 298, w: 22, h: 82 },
];

/**
 * Shared falling pixel particle overlay drawn across RUINS, BARS, and MATRIX
 * when `visualizer_particles` is enabled (and reduced-motion is off).
 */
function drawParticles(
  ctx: CanvasRenderingContext2D,
  motes: Mote[],
  bassEnergy: number,
  animateSignals: boolean,
  timeSec: number,
  primaryHex: string,
  secondaryHex: string,
) {
  for (let i = 0; i < motes.length; i += 1) {
    const mote = motes[i];
    if (animateSignals) {
      mote.y += mote.speed * (1 + bassEnergy * 2.2);
      if (mote.y >= STAGE_H) {
        mote.y = 2;
      }
    }
    const mx = Math.floor(mote.x + (animateSignals ? Math.sin(timeSec + mote.phase) * 1.2 : 0));
    const my = Math.floor(mote.y);
    ctx.fillStyle = i % 5 === 0 ? secondaryHex : primaryHex;
    ctx.globalAlpha = i % 3 === 0 ? 0.52 : 0.24;
    ctx.fillRect(mx, my, 1, i % 4 === 0 ? 2 : 1);
  }
  ctx.globalAlpha = 1;
}

/**
 * Dedicated Right-Bay Visual Monitor hosting the unobstructed 320x180 pixelated canvas.
 * Static monoliths stay strictly monochrome charcoal/grey; active theme accents drive
 * only moving bars, spectrum blocks/peaks, waveform stroke, and optional particles.
 */
export function PixelRuinsStage({
  mode,
  onChangeMode,
  isPlaying,
  occluded,
  soloMonitor,
  onToggleSoloMonitor,
  primaryHex = THEME_PRESETS.coral.primary,
  secondaryHex = THEME_PRESETS.coral.secondary,
}: PixelRuinsStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<VisualizerFrame>(EMPTY_FRAME);
  const motesRef = useRef<Mote[]>(createMotes());

  const visualizerParticles = useSettingsStore((s) => s.visualizerParticles);
  const particlesRef = useRef(visualizerParticles);
  particlesRef.current = visualizerParticles;

  const accentRef = useRef({ primary: primaryHex, secondary: secondaryHex });
  accentRef.current = { primary: primaryHex, secondary: secondaryHex };

  const [reducedMotion, setReducedMotion] = useState(false);
  const [pageVisible, setPageVisible] = useState(
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true,
  );

  const effectiveMode: StageMode = reducedMotion ? 'still' : mode;
  const modeRef = useRef<StageMode>(effectiveMode);
  modeRef.current = effectiveMode;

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
    const onFocus = () => setPageVisible(document.visibilityState === 'visible');
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', onFocus);

    let unlistenTrayHide: (() => void) | undefined;
    let active = true;
    if (isTauriRuntime()) {
      void listen('window:hidden-to-tray', () => {
        if (active) setPageVisible(false);
      }).then((fn) => {
        if (active) unlistenTrayHide = fn;
        else fn();
      });
    }

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', onFocus);
      unlistenTrayHide?.();
    };
  }, []);

  const shouldAnimate =
    effectiveMode !== 'still' && isPlaying && pageVisible && !occluded && !reducedMotion;

  // Strict resource gating: stop Rust FFT immediately when paused, hidden, occluded, or STILL.
  useEffect(() => {
    if (!shouldAnimate) {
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
  }, [shouldAnimate]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingEnabled = false;

    const clearFlatBlack = () => {
      ctx.globalAlpha = 1;
      ctx.fillStyle = RUINS_STATIC_COLORS.canvas;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    };

    const getBassEnergy = (frame: VisualizerFrame) =>
      frame.bands.slice(0, 8).reduce((acc, v) => acc + v, 0) / 8 || 0;

    const drawRuinsScene = (
      frame: VisualizerFrame,
      animateSignals: boolean,
      timeSec: number,
    ) => {
      const { primary, secondary } = accentRef.current;
      const baseY = STAGE_H;

      // Full-frame dithered night sky (strictly neutral dark charcoal).
      ctx.globalAlpha = 1;
      ctx.fillStyle = RUINS_STATIC_COLORS.skyDeep;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      ctx.fillStyle = RUINS_STATIC_COLORS.canvas;
      for (let y = 0; y < STAGE_H; y += 2) {
        if (y < 72) {
          const offset = y < 28 ? 0 : 2;
          for (let x = offset; x < STAGE_W; x += 4) {
            ctx.fillRect(x, y, 2, 1);
          }
        } else if (y > 142) {
          for (let x = 0; x < STAGE_W; x += 2) {
            ctx.fillRect(x, y, 1, 1);
          }
        }
      }

      // Restored Phase 5.7 RUINS moving vertical bar layout & scaling using active theme primary.
      const bassEnergy = getBassEnergy(frame);
      for (let i = 0; i < BAND_COUNT; i += 1) {
        const energy = animateSignals ? frame.bands[i] ?? 0 : 0.1 + ((i * 7) % 5) * 0.035;
        const colH = Math.max(4, Math.floor(energy * 118));
        const x = i * 8 + 2;
        ctx.fillStyle = primary;
        ctx.globalAlpha = animateSignals ? 0.16 + energy * 0.34 : 0.09;
        ctx.fillRect(x, baseY - colH, 4, colH);
        if (colH > 8 && i % 2 === 0) {
          ctx.globalAlpha = animateSignals ? 0.55 : 0.2;
          ctx.fillRect(x, baseY - colH - 2, 4, 1);
        }
      }
      ctx.globalAlpha = 1;

      // Clean static neutral charcoal/slate monoliths & arches — zero accent highlight caps.
      for (const m of MONOLITHS) {
        const topY = baseY - m.h;
        ctx.fillStyle = RUINS_STATIC_COLORS.outline;
        ctx.fillRect(m.x, topY, m.w, m.h);

        ctx.fillStyle = RUINS_STATIC_COLORS.bodyBase;
        ctx.fillRect(m.x + 1, topY + 1, Math.max(1, m.w - 2), Math.max(1, m.h - 1));

        ctx.fillStyle = RUINS_STATIC_COLORS.bodyInner;
        ctx.globalAlpha = 0.72;
        ctx.fillRect(m.x + 2, topY + 2, Math.max(1, m.w - 4), Math.max(1, m.h - 2));
        ctx.globalAlpha = 1;

        ctx.fillStyle = RUINS_STATIC_COLORS.skyDeep;
        ctx.fillRect(m.x, topY, 3, 3);

        // Subtle neutral grey 1px architectural top edge (no theme/accent color).
        ctx.fillStyle = RUINS_STATIC_COLORS.topEdge;
        ctx.fillRect(m.x + 3, topY, Math.max(1, m.w - 4), 1);

        if (m.arch) {
          const archW = Math.floor(m.w * 0.46);
          const archH = Math.floor(m.h * 0.48);
          const ax = m.x + Math.floor((m.w - archW) / 2);
          const ay = baseY - archH;
          ctx.fillStyle = RUINS_STATIC_COLORS.skyDeep;
          ctx.fillRect(ax, ay + 2, archW, archH - 2);
          ctx.fillRect(ax + 2, ay, archW - 4, 2);
          ctx.fillStyle = RUINS_STATIC_COLORS.topEdge;
          ctx.fillRect(ax + 2, ay, archW - 4, 1);
        }
      }

      if (particlesRef.current) {
        drawParticles(ctx, motesRef.current, bassEnergy, animateSignals, timeSec, primary, secondary);
      }
    };

    const drawBarsFullFrame = (frame: VisualizerFrame, timeSec: number) => {
      clearFlatBlack();
      const { primary, secondary } = accentRef.current;
      const innerW = INNER_RIGHT - INNER_LEFT; // 308
      const maxH = INNER_BOTTOM - BARS_MAX_TOP; // 164 (y = 10..174)
      const segStep = 4; // 2px bar segment + 2px gap
      const maxSegs = Math.floor(maxH / segStep); // 41
      const barW = 6;
      const bassEnergy = getBassEnergy(frame);

      for (let i = 0; i < BAND_COUNT; i += 1) {
        const val = Math.min(1, Math.max(0, frame.bands[i] ?? 0));
        const peak = Math.min(1, Math.max(0, frame.peaks[i] ?? 0));
        const segs = Math.round(val * maxSegs);
        const x = INNER_LEFT + Math.round((i * (innerW - barW)) / (BAND_COUNT - 1));

        for (let s = 0; s < maxSegs; s += 1) {
          const y = INNER_BOTTOM - (s + 1) * segStep + 2;
          if (s < segs) {
            ctx.fillStyle =
              s >= maxSegs - 6
                ? RUINS_STATIC_COLORS.peakCap
                : s >= maxSegs - 14
                  ? secondary
                  : primary;
            ctx.globalAlpha = 0.42 + 0.58 * ((s + 1) / maxSegs);
          } else {
            ctx.fillStyle = RUINS_STATIC_COLORS.gridDim;
            ctx.globalAlpha = 0.16;
          }
          ctx.fillRect(x, y, barW, 2);
        }

        if (peak > 0.02) {
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = RUINS_STATIC_COLORS.peakCap;
          const peakSeg = Math.min(maxSegs - 1, Math.max(0, Math.round(peak * maxSegs) - 1));
          const py = INNER_BOTTOM - (peakSeg + 1) * segStep + 1;
          ctx.fillRect(x, py, barW, 2);
        }
      }
      ctx.globalAlpha = 1;

      if (particlesRef.current) {
        drawParticles(ctx, motesRef.current, bassEnergy, shouldAnimate, timeSec, primary, secondary);
      }
    };

    const drawWaveFullFrame = (frame: VisualizerFrame) => {
      clearFlatBlack();
      const { primary } = accentRef.current;
      const innerW = INNER_RIGHT - INNER_LEFT; // 308

      // Subtle center pixel crosshair ticks.
      ctx.fillStyle = RUINS_STATIC_COLORS.gridDim;
      ctx.globalAlpha = 0.5;
      for (let x = INNER_LEFT; x < INNER_RIGHT; x += 4) {
        ctx.fillRect(x, WAVE_CENTER_Y, 2, 1);
      }
      const centerX = Math.floor((INNER_LEFT + INNER_RIGHT) / 2);
      for (let y = INNER_TOP; y < INNER_BOTTOM; y += 6) {
        ctx.fillRect(centerX, y, 1, 2);
      }
      ctx.globalAlpha = 1;

      const wave = frame.waveform;
      const step = innerW / Math.max(1, wave.length - 1);
      ctx.fillStyle = primary;
      for (let i = 0; i < wave.length; i += 1) {
        const s = Math.min(1, Math.max(-1, wave[i] ?? 0));
        const x = Math.round(INNER_LEFT + i * step);
        const y = Math.round(WAVE_CENTER_Y - s * WAVE_AMP);
        const segW = Math.max(2, Math.round(step));
        ctx.fillRect(x, y - 1, Math.min(segW, INNER_RIGHT - x), 2);
        if (i < wave.length - 1) {
          const nextS = Math.min(1, Math.max(-1, wave[i + 1] ?? 0));
          const ny = Math.round(WAVE_CENTER_Y - nextS * WAVE_AMP);
          const minY = Math.min(y, ny);
          ctx.fillRect(Math.min(x + segW - 1, INNER_RIGHT - 1), minY, 2, Math.max(2, Math.abs(ny - y)));
        }
      }
    };

    const drawMatrixFullFrame = (frame: VisualizerFrame, timeSec: number) => {
      clearFlatBlack();
      const { primary, secondary } = accentRef.current;
      const cols = 38;
      const rows = 21;
      const cell = 6;
      const pitchX = 8;
      const pitchY = 8;
      const startX = INNER_LEFT + Math.floor((INNER_RIGHT - INNER_LEFT - (cols * pitchX - 2)) / 2);
      const bassEnergy = getBassEnergy(frame);

      for (let c = 0; c < cols; c += 1) {
        const bandIdx = Math.floor((c / cols) * BAND_COUNT);
        const val = Math.min(1, Math.max(0, frame.bands[bandIdx] ?? 0));
        const lit = Math.round(val * rows);
        const x = startX + c * pitchX;
        for (let r = 0; r < rows; r += 1) {
          const y = INNER_BOTTOM - (r + 1) * pitchY + 2;
          if (r < lit) {
            ctx.fillStyle =
              r >= rows - 3
                ? RUINS_STATIC_COLORS.peakCap
                : r >= rows - 7
                  ? secondary
                  : primary;
            ctx.globalAlpha = 0.48 + 0.52 * ((r + 1) / rows);
          } else {
            ctx.fillStyle = RUINS_STATIC_COLORS.gridDim;
            ctx.globalAlpha = 0.18;
          }
          ctx.fillRect(x, y, cell, cell);
        }
      }
      ctx.globalAlpha = 1;

      if (particlesRef.current) {
        drawParticles(ctx, motesRef.current, bassEnergy, shouldAnimate, timeSec, primary, secondary);
      }
    };

    const renderFrame = (timeMs: number) => {
      const frame = frameRef.current;
      const currentMode = modeRef.current;
      const timeSec = timeMs / 1000;
      if (currentMode === 'bars') {
        drawBarsFullFrame(frame, timeSec);
      } else if (currentMode === 'wave') {
        drawWaveFullFrame(frame);
      } else if (currentMode === 'matrix') {
        drawMatrixFullFrame(frame, timeSec);
      } else {
        drawRuinsScene(frame, currentMode === 'ruins' && shouldAnimate, timeSec);
      }
    };

    renderFrame(0);
    if (!shouldAnimate) return;

    let rafId = 0;
    let lastDraw = 0;
    const loop = (now: number) => {
      if (now - lastDraw >= TARGET_FPS_MS) {
        lastDraw = now;
        renderFrame(now);
      }
      rafId = window.requestAnimationFrame(loop);
    };
    rafId = window.requestAnimationFrame(loop);

    return () => {
      window.cancelAnimationFrame(rafId);
    };
  }, [shouldAnimate, effectiveMode, visualizerParticles, primaryHex, secondaryHex]);

  return (
    <section
      aria-label="Visual monitor"
      data-testid="visual-monitor-bay"
      className="pixel-frame flex h-full min-h-0 min-w-0 flex-col overflow-hidden bg-[#0A0A0C]"
    >
      {/* 36px top pixel header bar */}
      <header className="flex h-[36px] shrink-0 items-center justify-between gap-2 border-b-2 border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3">
        <span className="truncate font-pixel text-[9px] uppercase text-[var(--text-secondary)]">
          MONITOR //{' '}
          <span style={{ color: primaryHex }}>{effectiveMode.toUpperCase()}</span>
        </span>

        <div className="flex shrink-0 items-center gap-1">
          <div role="group" aria-label="Stage visual mode" className="flex items-center gap-0.5">
            {STAGE_MODES.map((m) => {
              const isActive = effectiveMode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => onChangeMode(m)}
                  aria-pressed={isActive}
                  className={`px-2 py-0.5 font-pixel text-[8px] uppercase transition-colors ${
                    isActive
                      ? 'bg-[var(--accent-soft)] text-[var(--accent-primary)]'
                      : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
                  }`}
                >
                  {m}
                </button>
              );
            })}
          </div>

          <div aria-hidden="true" className="pixel-rule-v mx-1 h-4" />

          <button
            type="button"
            onClick={onToggleSoloMonitor}
            aria-label={soloMonitor ? 'Restore two-bay stage' : 'Expand solo monitor'}
            aria-pressed={soloMonitor}
            title={soloMonitor ? 'Restore two-bay stage (Esc)' : 'Solo Monitor'}
            className="pixel-btn h-6 w-6 p-0 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            {soloMonitor ? <CollapseIcon size={11} /> : <ExpandIcon size={11} />}
          </button>
        </div>
      </header>

      {/* Unobstructed full-frame 320x180 pixelated monitor viewport */}
      <div className="relative min-h-0 flex-1 overflow-hidden bg-[#0A0A0C]">
        <canvas
          ref={canvasRef}
          width={STAGE_W}
          height={STAGE_H}
          aria-hidden="true"
          className="pixel-canvas block h-full w-full"
          style={{ width: '100%', height: '100%', display: 'block' }}
        />
      </div>
    </section>
  );
}
