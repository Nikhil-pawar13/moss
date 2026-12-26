import { create } from 'zustand';
import {
  getPlaybackSnapshot,
  IpcError,
  isTauriRuntime,
  nextTrack,
  onPlaybackError,
  onPlaybackPosition,
  onPlaybackQueueChanged,
  onPlaybackStateChanged,
  pausePlayback,
  playContext,
  playTrack,
  previousTrack,
  resumePlayback,
  seekPlayback,
  setRepeat as setRepeatIpc,
  setShuffle as setShuffleIpc,
  setVolume as setVolumeIpc,
  toggleMute as toggleMuteIpc,
  togglePlayback as togglePlaybackIpc,
} from '@/lib/ipc';
import { usePlaybackClockStore } from '@/stores/playbackClockStore';
import { useQueueStore } from '@/stores/queueStore';
import type {
  PlaybackErrorPayload,
  PlaybackSnapshot,
  PlaybackStatePayload,
  PlaybackStatus,
  RepeatMode,
  Track,
} from '@/types/music';

interface PlayerState {
  currentTrack: Track | null;
  status: PlaybackStatus;
  volume: number;
  muted: boolean;
  repeatMode: RepeatMode;
  shuffleEnabled: boolean;
  sourceContext: string | null;
  nowPlayingOpen: boolean;
  queueDrawerOpen: boolean;
  lastError: PlaybackErrorPayload | null;
  setCurrentTrack: (track: Track | null) => void;
  setStatus: (status: PlaybackStatus) => void;
  setVolume: (volume: number) => void;
  toggleMute: () => void;
  cycleRepeatMode: () => void;
  toggleShuffle: () => void;
  setNowPlayingOpen: (open: boolean) => void;
  toggleNowPlaying: () => void;
  setQueueDrawerOpen: (open: boolean) => void;
  toggleQueueDrawer: () => void;
  clearError: () => void;
  applyStatePayload: (payload: PlaybackStatePayload) => void;
  applySnapshot: (snapshot: PlaybackSnapshot) => void;
  hydrate: () => Promise<void>;
  subscribeToEvents: () => Promise<() => void>;
  playTrackById: (trackId: number) => Promise<void>;
  playContextList: (trackIds: number[], startIndex: number, sourceContext?: string) => Promise<void>;
  togglePlayPause: () => Promise<void>;
  pause: () => Promise<void>;
  resume: () => Promise<void>;
  next: () => Promise<void>;
  previous: () => Promise<void>;
  seek: (positionMs: number) => Promise<void>;
  commitVolume: (volume: number) => Promise<void>;
  commitToggleMute: () => Promise<void>;
  commitSetShuffle: (enabled: boolean) => Promise<void>;
  commitSetRepeat: (mode: RepeatMode) => Promise<void>;
}

const REPEAT_CYCLE: readonly RepeatMode[] = ['off', 'all', 'one'];

function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(1, Math.max(0, value));
}

function toErrorPayload(error: unknown): PlaybackErrorPayload {
  if (error instanceof IpcError) {
    return { code: error.code, message: error.message, trackId: null };
  }
  return {
    code: 'UNKNOWN_ERROR',
    message: error instanceof Error ? error.message : String(error),
    trackId: null,
  };
}

export const usePlayerStore = create<PlayerState>((set, get) => ({
  currentTrack: null,
  status: 'stopped',
  volume: 1,
  muted: false,
  repeatMode: 'off',
  shuffleEnabled: false,
  sourceContext: null,
  nowPlayingOpen: false,
  queueDrawerOpen: false,
  lastError: null,

  setCurrentTrack: (track) => set({ currentTrack: track }),
  setStatus: (status) => set({ status }),
  setVolume: (volume) => set({ volume: clampVolume(volume), muted: false }),
  toggleMute: () => set((state) => ({ muted: !state.muted })),
  cycleRepeatMode: () => {
    const state = get();
    const next = REPEAT_CYCLE[(REPEAT_CYCLE.indexOf(state.repeatMode) + 1) % REPEAT_CYCLE.length];
    if (isTauriRuntime()) {
      void state.commitSetRepeat(next);
    } else {
      set({ repeatMode: next });
    }
  },
  toggleShuffle: () => {
    const state = get();
    if (isTauriRuntime()) {
      void state.commitSetShuffle(!state.shuffleEnabled);
    } else {
      set({ shuffleEnabled: !state.shuffleEnabled });
    }
  },
  setNowPlayingOpen: (open) => set({ nowPlayingOpen: open }),
  toggleNowPlaying: () => set((state) => ({ nowPlayingOpen: !state.nowPlayingOpen })),
  setQueueDrawerOpen: (open) => set({ queueDrawerOpen: open }),
  toggleQueueDrawer: () => set((state) => ({ queueDrawerOpen: !state.queueDrawerOpen })),
  clearError: () => set({ lastError: null }),

  applyStatePayload: (payload) =>
    set({
      currentTrack: payload.currentTrack,
      status: payload.status,
      volume: clampVolume(payload.volume),
      muted: payload.muted,
      shuffleEnabled: payload.shuffleEnabled,
      repeatMode: payload.repeatMode,
      sourceContext: payload.sourceContext,
    }),

  applySnapshot: (snapshot) => {
    get().applyStatePayload(snapshot.state);
    usePlaybackClockStore.getState().setClock(snapshot.position.positionMs, snapshot.position.durationMs);
    useQueueStore.getState().applyQueuePayload(snapshot.queue);
  },

  hydrate: async () => {
    if (!isTauriRuntime()) return;
    try {
      const snapshot = await getPlaybackSnapshot();
      get().applySnapshot(snapshot);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  subscribeToEvents: async () => {
    if (!isTauriRuntime()) return () => {};

    // High-frequency playback:position strictly updates ONLY playbackClockStore.
    const unlistenPosition = await onPlaybackPosition((pos) => {
      usePlaybackClockStore.getState().setClock(pos.positionMs, pos.durationMs);
    });

    const unlistenState = await onPlaybackStateChanged((payload) => {
      get().applyStatePayload(payload);
    });

    const unlistenQueue = await onPlaybackQueueChanged((payload) => {
      useQueueStore.getState().applyQueuePayload(payload);
    });

    const unlistenError = await onPlaybackError((payload) => {
      set({ lastError: payload });
    });

    return () => {
      unlistenPosition();
      unlistenState();
      unlistenQueue();
      unlistenError();
    };
  },

  playTrackById: async (trackId) => {
    set({ lastError: null });
    try {
      const snapshot = await playTrack(trackId);
      get().applySnapshot(snapshot);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  playContextList: async (trackIds, startIndex, sourceContext) => {
    if (trackIds.length === 0) return;
    set({ lastError: null });
    try {
      const snapshot = await playContext(trackIds, startIndex, sourceContext);
      get().applySnapshot(snapshot);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  togglePlayPause: async () => {
    if (!isTauriRuntime()) return;
    set({ lastError: null });
    try {
      const snapshot = await togglePlaybackIpc();
      get().applySnapshot(snapshot);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  pause: async () => {
    try {
      const snapshot = await pausePlayback();
      get().applySnapshot(snapshot);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  resume: async () => {
    try {
      const snapshot = await resumePlayback();
      get().applySnapshot(snapshot);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  next: async () => {
    try {
      const snapshot = await nextTrack();
      get().applySnapshot(snapshot);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  previous: async () => {
    try {
      const snapshot = await previousTrack();
      get().applySnapshot(snapshot);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  seek: async (positionMs) => {
    const dur = usePlaybackClockStore.getState().durationMs;
    const clamped = dur > 0 ? Math.min(dur, Math.max(0, positionMs)) : Math.max(0, positionMs);
    usePlaybackClockStore.getState().setPositionMs(clamped);
    if (!isTauriRuntime()) return;
    try {
      const snapshot = await seekPlayback(Math.floor(clamped));
      usePlaybackClockStore.getState().setClock(snapshot.position.positionMs, snapshot.position.durationMs);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  commitVolume: async (volume) => {
    const clamped = clampVolume(volume);
    set({ volume: clamped });
    if (!isTauriRuntime()) return;
    try {
      const snapshot = await setVolumeIpc(clamped);
      get().applyStatePayload(snapshot.state);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  commitToggleMute: async () => {
    if (!isTauriRuntime()) {
      set((state) => ({ muted: !state.muted }));
      return;
    }
    try {
      const snapshot = await toggleMuteIpc();
      get().applyStatePayload(snapshot.state);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  commitSetShuffle: async (enabled) => {
    try {
      const snapshot = await setShuffleIpc(enabled);
      get().applyStatePayload(snapshot.state);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },

  commitSetRepeat: async (mode) => {
    try {
      const snapshot = await setRepeatIpc(mode);
      get().applyStatePayload(snapshot.state);
    } catch (error: unknown) {
      set({ lastError: toErrorPayload(error) });
    }
  },
}));
