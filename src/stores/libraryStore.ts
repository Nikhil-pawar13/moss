import { create } from 'zustand';
import { getLibraryRoots, IpcError } from '@/lib/ipc';
import type { LibraryRoot, Track } from '@/types/music';

interface LibraryState {
  roots: LibraryRoot[];
  tracks: Track[];
  searchQuery: string;
  isLoading: boolean;
  error: string | null;
  setSearchQuery: (query: string) => void;
  setRoots: (roots: LibraryRoot[]) => void;
  setTracks: (tracks: Track[]) => void;
  loadRoots: () => Promise<void>;
}

export const useLibraryStore = create<LibraryState>((set) => ({
  roots: [],
  tracks: [],
  searchQuery: '',
  isLoading: false,
  error: null,

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setRoots: (roots) => set({ roots }),
  setTracks: (tracks) => set({ tracks }),

  loadRoots: async () => {
    set({ isLoading: true, error: null });
    try {
      const roots = await getLibraryRoots();
      set({ roots, isLoading: false });
    } catch (error: unknown) {
      const message =
        error instanceof IpcError
          ? `${error.code}: ${error.message}`
          : 'Failed to load library roots';
      set({ error: message, isLoading: false });
    }
  },
}));
