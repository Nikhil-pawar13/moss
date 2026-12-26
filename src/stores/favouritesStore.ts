import { create } from 'zustand';
import {
  getFavouriteTrackIds,
  getFavouriteTracks,
  IpcError,
  isTauriRuntime,
  toggleFavouriteTrack,
} from '@/lib/ipc';
import type { Track } from '@/types/music';

interface FavouritesState {
  favouriteIds: Set<number>;
  favouriteTracks: Track[];
  isLoading: boolean;
  error: string | null;
  isFavourite: (trackId: number) => boolean;
  loadIds: () => Promise<void>;
  loadTracks: () => Promise<void>;
  toggleFavourite: (trackId: number) => Promise<boolean>;
}

function formatError(error: unknown, fallback: string): string {
  if (error instanceof IpcError) return `${error.code}: ${error.message}`;
  return error instanceof Error ? error.message : fallback;
}

export const useFavouritesStore = create<FavouritesState>((set, get) => ({
  favouriteIds: new Set<number>(),
  favouriteTracks: [],
  isLoading: false,
  error: null,

  isFavourite: (trackId) => get().favouriteIds.has(trackId),

  loadIds: async () => {
    if (!isTauriRuntime()) return;
    try {
      const ids = await getFavouriteTrackIds();
      set({ favouriteIds: new Set(ids), error: null });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to load favourite IDs') });
    }
  },

  loadTracks: async () => {
    if (!isTauriRuntime()) return;
    set({ isLoading: true, error: null });
    try {
      const tracks = await getFavouriteTracks();
      set({
        favouriteTracks: tracks,
        favouriteIds: new Set(tracks.map((t) => t.id)),
        isLoading: false,
      });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to load favourite tracks'), isLoading: false });
    }
  },

  toggleFavourite: async (trackId) => {
    // Optimistic local update
    const prevIds = new Set(get().favouriteIds);
    const prevTracks = get().favouriteTracks;
    const optimisticNext = new Set(prevIds);
    const wasFav = optimisticNext.has(trackId);
    if (wasFav) {
      optimisticNext.delete(trackId);
    } else {
      optimisticNext.add(trackId);
    }
    set({
      favouriteIds: optimisticNext,
      favouriteTracks: wasFav ? prevTracks.filter((t) => t.id !== trackId) : prevTracks,
      error: null,
    });

    if (!isTauriRuntime()) {
      return !wasFav;
    }

    try {
      const confirmed = await toggleFavouriteTrack(trackId);
      set((state) => {
        const nextIds = new Set(state.favouriteIds);
        if (confirmed) nextIds.add(trackId);
        else nextIds.delete(trackId);
        return { favouriteIds: nextIds };
      });
      if (get().favouriteTracks.length > 0 || confirmed) {
        const tracks = await getFavouriteTracks();
        set({ favouriteTracks: tracks });
      }
      return confirmed;
    } catch (error: unknown) {
      // Revert optimistic update on failure
      set({
        favouriteIds: prevIds,
        favouriteTracks: prevTracks,
        error: formatError(error, 'Failed to toggle favourite'),
      });
      return wasFav;
    }
  },
}));
