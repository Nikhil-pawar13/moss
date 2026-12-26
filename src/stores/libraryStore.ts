import { create } from 'zustand';
import {
  addLibraryRoot,
  getAlbums,
  getAlbumTracks,
  getArtists,
  getArtistTracks,
  getLibraryRoots,
  getLibraryStats,
  getTracks,
  IpcError,
  isTauriRuntime,
  onLibraryScanComplete,
  onLibraryScanProgress,
  onLibraryUpdated,
  removeLibraryRoot,
  scanLibrary,
  searchLibrary,
} from '@/lib/ipc';
import type {
  AlbumSummary,
  ArtistSummary,
  LibraryRoot,
  LibraryStats,
  ScanProgress,
  ScanSummary,
  Track,
  TrackQuery,
} from '@/types/music';

interface LibraryState {
  roots: LibraryRoot[];
  tracks: Track[];
  searchResults: Track[];
  albums: AlbumSummary[];
  artists: ArtistSummary[];
  stats: LibraryStats;
  searchQuery: string;
  isLoading: boolean;
  isScanning: boolean;
  scanProgress: ScanProgress | null;
  lastScanSummary: ScanSummary | null;
  error: string | null;
  setSearchQuery: (query: string) => void;
  setRoots: (roots: LibraryRoot[]) => void;
  setTracks: (tracks: Track[]) => void;
  loadRoots: () => Promise<void>;
  loadTracks: (query?: TrackQuery) => Promise<void>;
  loadAlbums: () => Promise<void>;
  loadArtists: () => Promise<void>;
  loadStats: () => Promise<void>;
  refreshAll: () => Promise<void>;
  runSearch: (query: string) => Promise<void>;
  addRoot: (path: string) => Promise<boolean>;
  removeRoot: (id: number) => Promise<boolean>;
  triggerScan: () => Promise<void>;
  fetchAlbumTracks: (albumId: number) => Promise<Track[]>;
  fetchArtistTracks: (artistId: number) => Promise<Track[]>;
  subscribeToEvents: () => Promise<() => void>;
}

const EMPTY_STATS: LibraryStats = {
  trackCount: 0,
  albumCount: 0,
  artistCount: 0,
  rootCount: 0,
};

function formatError(error: unknown, fallback: string): string {
  if (error instanceof IpcError) {
    return `${error.code}: ${error.message}`;
  }
  return error instanceof Error ? error.message : fallback;
}

export const useLibraryStore = create<LibraryState>((set, get) => ({
  roots: [],
  tracks: [],
  searchResults: [],
  albums: [],
  artists: [],
  stats: EMPTY_STATS,
  searchQuery: '',
  isLoading: false,
  isScanning: false,
  scanProgress: null,
  lastScanSummary: null,
  error: null,

  setSearchQuery: (searchQuery) => set({ searchQuery }),
  setRoots: (roots) => set({ roots }),
  setTracks: (tracks) => set({ tracks }),

  loadRoots: async () => {
    if (!isTauriRuntime()) return;
    set({ isLoading: true, error: null });
    try {
      const roots = await getLibraryRoots();
      set({ roots, isLoading: false });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to load library roots'), isLoading: false });
    }
  },

  loadTracks: async (query) => {
    if (!isTauriRuntime()) return;
    set({ isLoading: true, error: null });
    try {
      const tracks = await getTracks(query);
      set({ tracks, isLoading: false });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to load tracks'), isLoading: false });
    }
  },

  loadAlbums: async () => {
    if (!isTauriRuntime()) return;
    set({ isLoading: true, error: null });
    try {
      const albums = await getAlbums();
      set({ albums, isLoading: false });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to load albums'), isLoading: false });
    }
  },

  loadArtists: async () => {
    if (!isTauriRuntime()) return;
    set({ isLoading: true, error: null });
    try {
      const artists = await getArtists();
      set({ artists, isLoading: false });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to load artists'), isLoading: false });
    }
  },

  loadStats: async () => {
    if (!isTauriRuntime()) return;
    try {
      const stats = await getLibraryStats();
      set({ stats });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to load library stats') });
    }
  },

  refreshAll: async () => {
    if (!isTauriRuntime()) return;
    set({ isLoading: true, error: null });
    try {
      const [roots, tracks, albums, artists, stats] = await Promise.all([
        getLibraryRoots(),
        getTracks(),
        getAlbums(),
        getArtists(),
        getLibraryStats(),
      ]);
      set({ roots, tracks, albums, artists, stats, isLoading: false });

      const query = get().searchQuery.trim();
      if (query) {
        const searchResults = await searchLibrary(query);
        set({ searchResults });
      }
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to refresh library'), isLoading: false });
    }
  },

  runSearch: async (query) => {
    set({ searchQuery: query });
    const trimmed = query.trim();
    if (!trimmed || !isTauriRuntime()) {
      set({ searchResults: [] });
      return;
    }

    try {
      const searchResults = await searchLibrary(trimmed);
      set({ searchResults, error: null });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Search failed') });
    }
  },

  addRoot: async (path) => {
    set({ error: null, isScanning: true });
    try {
      await addLibraryRoot(path);
      await get().loadRoots();
      await get().loadStats();
      return true;
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to add library folder'), isScanning: false });
      return false;
    }
  },

  removeRoot: async (id) => {
    set({ error: null });
    try {
      await removeLibraryRoot(id);
      await get().refreshAll();
      return true;
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to remove library folder') });
      return false;
    }
  },

  triggerScan: async () => {
    set({ error: null, isScanning: true, scanProgress: null });
    try {
      await scanLibrary();
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to start library scan'), isScanning: false });
    }
  },

  fetchAlbumTracks: async (albumId) => {
    if (!isTauriRuntime()) return [];
    return getAlbumTracks(albumId);
  },

  fetchArtistTracks: async (artistId) => {
    if (!isTauriRuntime()) return [];
    return getArtistTracks(artistId);
  },

  subscribeToEvents: async () => {
    if (!isTauriRuntime()) return () => {};

    const unlistenProgress = await onLibraryScanProgress((progress) => {
      set({ isScanning: true, scanProgress: progress });
    });

    const unlistenComplete = await onLibraryScanComplete((summary) => {
      set({ isScanning: false, lastScanSummary: summary, scanProgress: null });
      void get().refreshAll();
    });

    const unlistenUpdated = await onLibraryUpdated(() => {
      void get().refreshAll();
    });

    return () => {
      unlistenProgress();
      unlistenComplete();
      unlistenUpdated();
    };
  },
}));
