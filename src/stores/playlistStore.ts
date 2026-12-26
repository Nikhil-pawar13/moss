import { create } from 'zustand';
import {
  addTracksToPlaylist,
  createPlaylist,
  deletePlaylist,
  getPlaylistTracks,
  IpcError,
  isTauriRuntime,
  listPlaylists,
  removePlaylistItem,
  renamePlaylist,
  reorderPlaylistItem,
} from '@/lib/ipc';
import type { PlaylistSummary, PlaylistTrackItem } from '@/types/music';

interface PlaylistState {
  playlists: PlaylistSummary[];
  activePlaylistId: number | null;
  activeItems: PlaylistTrackItem[];
  isLoading: boolean;
  error: string | null;
  loadPlaylists: () => Promise<void>;
  selectPlaylist: (playlistId: number | null) => Promise<void>;
  create: (name: string, description?: string) => Promise<PlaylistSummary | null>;
  rename: (playlistId: number, name: string, description?: string) => Promise<boolean>;
  remove: (playlistId: number) => Promise<boolean>;
  addTracks: (playlistId: number, trackIds: number[]) => Promise<number>;
  removeItem: (playlistId: number, position: number) => Promise<void>;
  reorderItem: (playlistId: number, fromIndex: number, toIndex: number) => Promise<void>;
  clearError: () => void;
}

function formatError(error: unknown, fallback: string): string {
  if (error instanceof IpcError) return `${error.code}: ${error.message}`;
  return error instanceof Error ? error.message : fallback;
}

export const usePlaylistStore = create<PlaylistState>((set, get) => ({
  playlists: [],
  activePlaylistId: null,
  activeItems: [],
  isLoading: false,
  error: null,

  clearError: () => set({ error: null }),

  loadPlaylists: async () => {
    if (!isTauriRuntime()) return;
    set({ isLoading: true, error: null });
    try {
      const playlists = await listPlaylists();
      set({ playlists, isLoading: false });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to load playlists'), isLoading: false });
    }
  },

  selectPlaylist: async (playlistId) => {
    set({ activePlaylistId: playlistId, error: null });
    if (playlistId === null || !isTauriRuntime()) {
      set({ activeItems: [] });
      return;
    }
    set({ isLoading: true });
    try {
      const activeItems = await getPlaylistTracks(playlistId);
      set({ activeItems, isLoading: false });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to load playlist tracks'), isLoading: false });
    }
  },

  create: async (name, description) => {
    set({ error: null });
    try {
      const created = await createPlaylist(name, description);
      set((state) => ({
        playlists: [created, ...state.playlists],
      }));
      return created;
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to create playlist') });
      return null;
    }
  },

  rename: async (playlistId, name, description) => {
    set({ error: null });
    try {
      const updated = await renamePlaylist(playlistId, name, description);
      set((state) => ({
        playlists: state.playlists.map((p) => (p.id === playlistId ? updated : p)),
      }));
      return true;
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to rename playlist') });
      return false;
    }
  },

  remove: async (playlistId) => {
    set({ error: null });
    try {
      await deletePlaylist(playlistId);
      set((state) => ({
        playlists: state.playlists.filter((p) => p.id !== playlistId),
        activePlaylistId: state.activePlaylistId === playlistId ? null : state.activePlaylistId,
        activeItems: state.activePlaylistId === playlistId ? [] : state.activeItems,
      }));
      return true;
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to delete playlist') });
      return false;
    }
  },

  addTracks: async (playlistId, trackIds) => {
    set({ error: null });
    try {
      const added = await addTracksToPlaylist(playlistId, trackIds);
      await get().loadPlaylists();
      if (get().activePlaylistId === playlistId) {
        const activeItems = await getPlaylistTracks(playlistId);
        set({ activeItems });
      }
      return added;
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to add tracks to playlist') });
      return 0;
    }
  },

  removeItem: async (playlistId, position) => {
    set({ error: null });
    try {
      await removePlaylistItem(playlistId, position);
      const [activeItems, playlists] = await Promise.all([
        getPlaylistTracks(playlistId),
        listPlaylists(),
      ]);
      set({ activeItems, playlists });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to remove track from playlist') });
    }
  },

  reorderItem: async (playlistId, fromIndex, toIndex) => {
    set({ error: null });
    try {
      await reorderPlaylistItem(playlistId, fromIndex, toIndex);
      const activeItems = await getPlaylistTracks(playlistId);
      set({ activeItems });
    } catch (error: unknown) {
      set({ error: formatError(error, 'Failed to reorder playlist item') });
    }
  },
}));
