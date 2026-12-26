import { create } from 'zustand';
import type { Track } from '@/types/music';

interface QueueState {
  items: Track[];
  currentIndex: number;
  setQueue: (items: Track[], startIndex?: number) => void;
  enqueue: (track: Track) => void;
  removeAt: (index: number) => void;
  setCurrentIndex: (index: number) => void;
  clear: () => void;
}

export const useQueueStore = create<QueueState>((set) => ({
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
}));
