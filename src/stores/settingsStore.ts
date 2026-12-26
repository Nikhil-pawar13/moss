import { create } from 'zustand';
import { getAppInfo, getSettings, IpcError, isTauriRuntime, setSetting } from '@/lib/ipc';
import type { AppInfo, SettingsMap } from '@/types/music';

interface SettingsState {
  appInfo: AppInfo | null;
  settings: SettingsMap;
  ipcAvailable: boolean;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  lastSavedKey: string | null;
  hydrate: () => Promise<void>;
  loadAppInfo: () => Promise<void>;
  loadSettings: () => Promise<void>;
  updateSetting: (key: string, value: string) => Promise<boolean>;
}

function formatIpcError(error: unknown): string {
  if (error instanceof IpcError) {
    return `${error.code}: ${error.message}`;
  }
  return error instanceof Error ? error.message : 'Unexpected IPC error';
}

export const useSettingsStore = create<SettingsState>((set) => ({
  appInfo: null,
  settings: {},
  ipcAvailable: isTauriRuntime(),
  isLoading: false,
  isSaving: false,
  error: null,
  lastSavedKey: null,

  hydrate: async () => {
    const ipcAvailable = isTauriRuntime();
    set({ ipcAvailable, isLoading: true, error: null });
    if (!ipcAvailable) {
      set({ isLoading: false });
      return;
    }

    try {
      const [appInfo, settings] = await Promise.all([getAppInfo(), getSettings()]);
      set({ appInfo, settings, isLoading: false });
    } catch (error: unknown) {
      set({ error: formatIpcError(error), isLoading: false });
    }
  },

  loadAppInfo: async () => {
    const ipcAvailable = isTauriRuntime();
    set({ ipcAvailable, isLoading: true, error: null });
    if (!ipcAvailable) {
      set({ isLoading: false });
      return;
    }

    try {
      const appInfo = await getAppInfo();
      set({ appInfo, isLoading: false });
    } catch (error: unknown) {
      set({ error: formatIpcError(error), isLoading: false });
    }
  },

  loadSettings: async () => {
    const ipcAvailable = isTauriRuntime();
    set({ ipcAvailable, isLoading: true, error: null });
    if (!ipcAvailable) {
      set({ isLoading: false });
      return;
    }

    try {
      const settings = await getSettings();
      set({ settings, isLoading: false });
    } catch (error: unknown) {
      set({ error: formatIpcError(error), isLoading: false });
    }
  },

  updateSetting: async (key, value) => {
    set({ isSaving: true, error: null, lastSavedKey: null });
    try {
      const entry = await setSetting(key, value);
      set((state) => ({
        settings: { ...state.settings, [entry.key]: entry.value },
        isSaving: false,
        lastSavedKey: entry.key,
      }));
      return true;
    } catch (error: unknown) {
      set({ error: formatIpcError(error), isSaving: false });
      return false;
    }
  },
}));
