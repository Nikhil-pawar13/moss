import { create } from 'zustand';

interface PlaybackClockState {
  positionMs: number;
  durationMs: number;
  setPositionMs: (positionMs: number) => void;
  setDurationMs: (durationMs: number) => void;
  resetClock: () => void;
}

function normalizeMs(value: number): number {
  if (!Number.isFinite(value) || value < 0) return 0;
  return Math.floor(value);
}

/**
 * Isolated high-frequency playback time store.
 * Keeps seekbar/clock re-renders decoupled from player metadata and shell views.
 */
export const usePlaybackClockStore = create<PlaybackClockState>((set) => ({
  positionMs: 0,
  durationMs: 0,

  setPositionMs: (positionMs) => set({ positionMs: normalizeMs(positionMs) }),
  setDurationMs: (durationMs) => set({ durationMs: normalizeMs(durationMs) }),
  resetClock: () => set({ positionMs: 0, durationMs: 0 }),
}));
