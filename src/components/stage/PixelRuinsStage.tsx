import { useEffect, useMemo, useRef, useState } from 'react';
import { listen } from '@tauri-apps/api/event';
import { CollapseIcon, ExpandIcon } from '@/components/icons/PixelIcons';
import { deriveStagePalette } from '@/lib/color';
import { isTauriRuntime, startVisualizer, stopVisualizer } from '@/lib/ipc';
import type { StageMode, VisualizerFrame } from '@/types/music';

interface PixelRuinsStageProps {
  mode: StageMode;
  onChangeMode: (mode: StageMode) => void;
  isPlaying: boolean;
  occluded: boolean;
  soloMonitor: boolean;
  onToggleSoloMonitor: () => void;
  dominantHex?: string | null;
  accentHex?: string | null;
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
 * Dedicated Right-Bay Visual Monitor hosting the unobstructed 320x180 pixelated canvas
 * beneath a crisp 36px pixel header bar with mode switcher and Solo Monitor toggle.
 */
export function PixelRuinsStage({
  mode,
  onChangeMode,
  isPlaying,
  occluded,
  soloMonitor,
  onToggleSoloMonitor,
  dominantHex,
  accentHex,
}: PixelRuinsStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<VisualizerFrame>(EMPTY_FRAME);
  const motesRef = useRef<Mote[]>(createMotes());

  const [reducedMotion, setReducedMotion] = useState(false);
  const [pageVisible, setPageVisible] = useState(
    typeof document !== 'undefined' ? document.visibilityState === 'visible' : true,
  );

  const palette = useMemo(
    () => deriveStagePalette(dominantHex, accentHex),
    [dominantHex, accentHex],
  );
  const paletteRef = useRef(palette);
  paletteRef.current = palette;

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
    const onFocus = () => setPageVisible(true);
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
      ctx.fillStyle = '#0A0A0C';
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);
    };

    const drawRuinsScene = (
      frame: VisualizerFrame,
      animateSignals: boolean,
      timeSec: number,
    ) => {
      const { skyDeep, ruinMid, signalAccent } = paletteRef.current;
      const baseY = STAGE_H; // Ground base sits cleanly at y = 180 (no bottom anchor strip).

      // Full-frame dithered night sky.
      ctx.globalAlpha = 1;
      ctx.fillStyle = skyDeep;
      ctx.fillRect(0, 0, STAGE_W, STAGE_H);

      ctx.fillStyle = '#0A0A0C';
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

      // Reactive vertical pixel signal columns rising cleanly from y = 180 behind the skyline.
      const bassEnergy = frame.bands.slice(0, 8).reduce((acc, v) => acc + v, 0) / 8 || 0;
      for (let i = 0; i < BAND_COUNT; i += 1) {
        const energy = animateSignals ? frame.bands[i] ?? 0 : 0.1 + ((i * 7) % 5) * 0.035;
        const colH = Math.max(4, Math.floor(energy * 118));
        const x = i * 8 + 2;
        ctx.fillStyle = signalAccent;
        ctx.globalAlpha = animateSignals ? 0.16 + energy * 0.34 : 0.09;
        ctx.fillRect(x, baseY - colH, 4, colH);
        if (colH > 8 && i % 2 === 0) {
          ctx.globalAlpha = animateSignals ? 0.55 : 0.2;
          ctx.fillRect(x, baseY - colH - 2, 4, 1);
        }
      }
      ctx.globalAlpha = 1;

      // Weathered monoliths & brutalist arches anchored directly at y = 180.
      for (const m of MONOLITHS) {
        const topY = baseY - m.h;
        ctx.fillStyle = '#0D0D11';
        ctx.fillRect(m.x, topY, m.w, m.h);

        ctx.fillStyle = ruinMid;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(m.x + 2, topY + 2, Math.max(1, m.w - 4), Math.max(1, m.h - 2));
        ctx.globalAlpha = 1;

        ctx.fillStyle = skyDeep;
        ctx.fillRect(m.x, topY, 3, 3);

        ctx.fillStyle = signalAccent;
        ctx.globalAlpha = animateSignals ? 0.38 + bassEnergy * 0.42 : 0.3;
        ctx.fillRect(m.x + 3, topY, Math.max(1, m.w - 4), 1);
        ctx.globalAlpha = 1;

        if (m.arch) {
          const archW = Math.floor(m.w * 0.46);
          const archH = Math.floor(m.h * 0.48);
          const ax = m.x + Math.floor((m.w - archW) / 2);
          const ay = baseY - archH;
          ctx.fillStyle = skyDeep;
          ctx.fillRect(ax, ay + 2, archW, archH - 2);
          ctx.fillRect(ax + 2, ay, archW - 4, 2);
          ctx.fillStyle = signalAccent;
          ctx.globalAlpha = 0.28;
          ctx.fillRect(ax + 2, ay, archW - 4, 1);
          ctx.globalAlpha = 1;
        }
      }

      // Sparse 1px drifting spore/rain motes across the full height.
      ctx.fillStyle = signalAccent;
      const motes = motesRef.current;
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
        ctx.globalAlpha = i % 3 === 0 ? 0.55 : 0.26;
        ctx.fillRect(mx, my, 1, i % 4 === 0 ? 2 : 1);
      }
      ctx.globalAlpha = 1;
    };

    const drawBarsFullFrame = (frame: VisualizerFrame) => {
      // Uniform #0A0A0C background — zero horizon band, zero bottom black void.
      clearFlatBlack();
      const { signalAccent, ruinMid } = paletteRef.current;
      const innerW = INNER_RIGHT - INNER_LEFT; // 308
      const maxH = INNER_BOTTOM - BARS_MAX_TOP; // 164 (y = 10..174)
      const segStep = 4; // 2px bar segment + 2px gap
      const maxSegs = Math.floor(maxH / segStep); // 41
      const barW = 6;

      for (let i = 0; i < BAND_COUNT; i += 1) {
        const val = Math.min(1, Math.max(0, frame.bands[i] ?? 0));
        const peak = Math.min(1, Math.max(0, frame.peaks[i] ?? 0));
        const segs = Math.round(val * maxSegs);
        // Evenly distribute 40 bars spanning x = 6 to x = 314.
        const x = INNER_LEFT + Math.round((i * (innerW - barW)) / (BAND_COUNT - 1));

        for (let s = 0; s < maxSegs; s += 1) {
          const y = INNER_BOTTOM - (s + 1) * segStep + 2;
          if (s < segs) {
            ctx.fillStyle = s >= maxSegs - 6 ? '#F2F0EC' : signalAccent;
            ctx.globalAlpha = 0.42 + 0.58 * ((s + 1) / maxSegs);
          } else {
            ctx.fillStyle = ruinMid;
            ctx.globalAlpha = 0.12;
          }
          ctx.fillRect(x, y, barW, 2);
        }

        if (peak > 0.02) {
          ctx.globalAlpha = 0.95;
          ctx.fillStyle = '#F2F0EC';
          const peakSeg = Math.min(maxSegs - 1, Math.max(0, Math.round(peak * maxSegs) - 1));
          const py = INNER_BOTTOM - (peakSeg + 1) * segStep + 1;
          ctx.fillRect(x, py, barW, 2);
        }
      }
      ctx.globalAlpha = 1;
    };

    const drawWaveFullFrame = (frame: VisualizerFrame) => {
      // Uniform #0A0A0C background — zero horizon band, zero bottom black void.
      clearFlatBlack();
      const { signalAccent, ruinMid } = paletteRef.current;
      const innerW = INNER_RIGHT - INNER_LEFT; // 308

      // Subtle center pixel crosshair ticks (y = 90 horizontal dotted axis + center vertical tick).
      ctx.fillStyle = ruinMid;
      ctx.globalAlpha = 0.36;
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
      ctx.fillStyle = signalAccent;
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

    const drawMatrixFullFrame = (frame: VisualizerFrame) => {
      // Uniform #0A0A0C background — fills x = 6..314, y = 6..174 evenly, anchored at bottom y = 174.
      clearFlatBlack();
      const { signalAccent, ruinMid } = paletteRef.current;
      const cols = 38;
      const rows = 21;
      const cell = 6;
      const pitchX = 8; // 38 * 8 - 2 = 302px inside 308px
      const pitchY = 8; // 21 * 8 - 2 = 166px inside 168px
      const startX = INNER_LEFT + Math.floor((INNER_RIGHT - INNER_LEFT - (cols * pitchX - 2)) / 2);

      for (let c = 0; c < cols; c += 1) {
        const bandIdx = Math.floor((c / cols) * BAND_COUNT);
        const val = Math.min(1, Math.max(0, frame.bands[bandIdx] ?? 0));
        const lit = Math.round(val * rows);
        const x = startX + c * pitchX;
        for (let r = 0; r < rows; r += 1) {
          // Bottom-anchored row math hitting INNER_BOTTOM (y = 174) exactly.
          const y = INNER_BOTTOM - (r + 1) * pitchY + 2;
          if (r < lit) {
            ctx.fillStyle = r >= rows - 3 ? '#F2F0EC' : signalAccent;
            ctx.globalAlpha = 0.48 + 0.52 * ((r + 1) / rows);
          } else {
            ctx.fillStyle = ruinMid;
            ctx.globalAlpha = 0.14;
          }
          ctx.fillRect(x, y, cell, cell);
        }
      }
      ctx.globalAlpha = 1;
    };

    const renderFrame = (timeMs: number) => {
      const frame = frameRef.current;
      const currentMode = modeRef.current;
      if (currentMode === 'bars') {
        drawBarsFullFrame(frame);
      } else if (currentMode === 'wave') {
        drawWaveFullFrame(frame);
      } else if (currentMode === 'matrix') {
        drawMatrixFullFrame(frame);
      } else {
        drawRuinsScene(frame, currentMode === 'ruins' && shouldAnimate, timeMs / 1000);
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
  }, [shouldAnimate, palette, effectiveMode]);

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
          <span style={{ color: palette.signalAccent }}>{effectiveMode.toUpperCase()}</span>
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
                  style={isActive ? { color: palette.signalAccent } : undefined}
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
