import { create } from 'zustand';
import {
  clearQueue as clearQueueIpc,
  enqueueEnd as enqueueEndIpc,
  enqueueNext as enqueueNextIpc,
  isTauriRuntime,
  playContext,
  removeQueueItem as removeQueueItemIpc,
  reorderQueue as reorderQueueIpc,
} from '@/lib/ipc';
import type { PlaybackQueuePayload, Track } from '@/types/music';

interface QueueState {
  items: Track[];
  currentIndex: number;
  setQueue: (items: Track[], startIndex?: number) => void;
  enqueue: (track: Track) => void;
  removeAt: (index: number) => void;
  setCurrentIndex: (index: number) => void;
  clear: () => void;
  applyQueuePayload: (payload: PlaybackQueuePayload) => void;
  enqueueNext: (trackId: number) => Promise<void>;
  enqueueEnd: (trackId: number) => Promise<void>;
  removeItem: (index: number) => Promise<void>;
  reorder: (fromIndex: number, toIndex: number) => Promise<void>;
  clearAll: () => Promise<void>;
  jumpToIndex: (index: number) => Promise<void>;
}

export const useQueueStore = create<QueueState>((set, get) => ({
  items: [],
  currentIndex: -1,

  setQueue: (items, startIndex = 0) =>
    set({
      items,
      currentIndex:
        items.length === 0 ? -1 : Math.min(Math.max(0, startIndex), items.length - 1),
    }),

  enqueue: (track) =>
    set((state) => ({
      items: [...state.items, track],
      currentIndex: state.currentIndex === -1 ? 0 : state.currentIndex,
    })),

  removeAt: (index) =>
    set((state) => {
      if (index < 0 || index >= state.items.length) return state;
      const items = state.items.filter((_, i) => i !== index);
      let currentIndex = state.currentIndex;
      if (items.length === 0) {
        currentIndex = -1;
      } else if (index < currentIndex) {
        currentIndex -= 1;
      } else if (currentIndex >= items.length) {
        currentIndex = items.length - 1;
      }
      return { items, currentIndex };
    }),

  setCurrentIndex: (index) =>
    set((state) => {
      if (state.items.length === 0) return { currentIndex: -1 };
      return { currentIndex: Math.min(Math.max(0, index), state.items.length - 1) };
    }),

  clear: () => set({ items: [], currentIndex: -1 }),

  applyQueuePayload: (payload) =>
    set({
      items: payload.items,
      currentIndex: payload.currentIndex ?? -1,
    }),

  enqueueNext: async (trackId) => {
    if (!isTauriRuntime()) return;
    const snapshot = await enqueueNextIpc(trackId);
    get().applyQueuePayload(snapshot.queue);
  },

  enqueueEnd: async (trackId) => {
    if (!isTauriRuntime()) return;
    const snapshot = await enqueueEndIpc(trackId);
    get().applyQueuePayload(snapshot.queue);
  },

  removeItem: async (index) => {
    if (!isTauriRuntime()) {
      get().removeAt(index);
      return;
    }
    const snapshot = await removeQueueItemIpc(index);
    get().applyQueuePayload(snapshot.queue);
  },

  reorder: async (fromIndex, toIndex) => {
    if (!isTauriRuntime()) return;
    const snapshot = await reorderQueueIpc(fromIndex, toIndex);
    get().applyQueuePayload(snapshot.queue);
  },

  clearAll: async () => {
    if (!isTauriRuntime()) {
      get().clear();
      return;
    }
    const snapshot = await clearQueueIpc();
    get().applyQueuePayload(snapshot.queue);
  },

  jumpToIndex: async (index) => {
    const { items } = get();
    if (!isTauriRuntime() || index < 0 || index >= items.length) return;
    const snapshot = await playContext(
      items.map((t) => t.id),
      index,
      'queue',
    );
    get().applyQueuePayload(snapshot.queue);
  },
}));
