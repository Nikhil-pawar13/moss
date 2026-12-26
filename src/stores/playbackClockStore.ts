import { create } from 'zustand';

interface PlaybackClockState {
  positionMs: number;
  durationMs: number;
  setPositionMs: (positionMs: number) => void;
  setDurationMs: (durationMs: number) => void;
  setClock: (positionMs: number, durationMs: number) => void;
  resetClock: () => void;
}

function normalizeMs(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

/**
 * Isolated high-frequency playback time store (~4 Hz from backend).
 * Keeps seekbar/clock re-renders strictly decoupled from playerStore, queueStore, and library views.
 */
export const usePlaybackClockStore = create<PlaybackClockState>((set) => ({
  positionMs: 0,
  durationMs: 0,

  setPositionMs: (positionMs) => set({ positionMs: normalizeMs(positionMs) }),
  setDurationMs: (durationMs) => set({ durationMs: normalizeMs(durationMs) }),
  setClock: (positionMs, durationMs) =>
    set({ positionMs: normalizeMs(positionMs), durationMs: normalizeMs(durationMs) }),
  resetClock: () => set({ positionMs: 0, durationMs: 0 }),
}));
