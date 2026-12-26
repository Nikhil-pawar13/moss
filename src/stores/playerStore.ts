import { create } from 'zustand';
import type { PlaybackStatus, RepeatMode, Track } from '@/types/music';

interface PlayerState {
  currentTrack: Track | null;
  status: PlaybackStatus;
  volume: number;
  muted: boolean;
  repeatMode: RepeatMode;
  shuffleEnabled: boolean;
  nowPlayingOpen: boolean;
  setCurrentTrack: (track: Track | null) => void;
  setStatus: (status: PlaybackStatus) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  cycleRepeatMode: () => void;
  toggleShuffle: () => void;
  setNowPlayingOpen: (open: boolean) => void;
  toggleNowPlaying: () => void;
}

const REPEAT_CYCLE: readonly RepeatMode[] = ['off', 'all', 'one'];

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

export const usePlayerStore = create<PlayerState>((set) => ({
  currentTrack: null,
  status: 'stopped',
  volume: 1,
  muted: false,
  repeatMode: 'off',
  shuffleEnabled: false,
  nowPlayingOpen: false,

  setCurrentTrack: (track) => set({ currentTrack: track }),
  setStatus: (status) => set({ status }),
  setVolume: (volume) => set({ volume: clampVolume(volume), muted: false }),
  toggleMute: () => set((state) => ({ muted: !state.muted })),
  cycleRepeatMode: () =>
    set((state) => {
      const idx = REPEAT_CYCLE.indexOf(state.repeatMode);
      return { repeatMode: REPEAT_CYCLE[(idx + 1) % REPEAT_CYCLE.length] };
    }),
  toggleShuffle: () => set((state) => ({ shuffleEnabled: !state.shuffleEnabled })),
  setNowPlayingOpen: (open) => set({ nowPlayingOpen: open }),
  toggleNowPlaying: () => set((state) => ({ nowPlayingOpen: !state.nowPlayingOpen })),
}));
