import { create } from 'zustand';
import { getAppInfo, getSettings, IpcError, isTauriRuntime, setSetting } from '@/lib/ipc';
import type { AppInfo, SettingsMap, VisualizerMode } from '@/types/music';

interface SettingsState {
  appInfo: AppInfo | null;
  settings: SettingsMap;
  visualizerEnabled: boolean;
  visualizerMode: VisualizerMode;
  ipcAvailable: boolean;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  lastSavedKey: string | null;
  hydrate: () => Promise<void>;
  loadAppInfo: () => Promise<void>;
  loadSettings: () => Promise<void>;
  updateSetting: (key: string, value: string) => Promise<boolean>;
  setVisualizerEnabled: (enabled: boolean) => Promise<void>;
  setVisualizerMode: (mode: VisualizerMode) => Promise<void>;
}

function parseVisualizerMode(value: string | undefined): VisualizerMode {
  if (value === 'wave' || value === 'matrix' || value === 'bars') return value;
  return 'bars';
}

function formatIpcError(error: unknown): string {
  if (error instanceof IpcError) {
    return `${error.code}: ${error.message}`;
  }
  return error instanceof Error ? error.message : 'Unexpected IPC error';
}

export const useSettingsStore = create<SettingsState>((set, get) => ({
  appInfo: null,
  settings: {},
  visualizerEnabled: false,
  visualizerMode: 'bars',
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
      set({
        appInfo,
        settings,
        visualizerEnabled: settings.visualizer_enabled === 'true',
        visualizerMode: parseVisualizerMode(settings.visualizer_mode),
        isLoading: false,
      });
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
      set({
        settings,
        visualizerEnabled: settings.visualizer_enabled === 'true',
        visualizerMode: parseVisualizerMode(settings.visualizer_mode),
        isLoading: false,
      });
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
        visualizerEnabled:
          entry.key === 'visualizer_enabled' ? entry.value === 'true' : state.visualizerEnabled,
        visualizerMode:
          entry.key === 'visualizer_mode'
            ? parseVisualizerMode(entry.value)
            : state.visualizerMode,
        isSaving: false,
        lastSavedKey: entry.key,
      }));
      return true;
    } catch (error: unknown) {
      set({ error: formatIpcError(error), isSaving: false });
      return false;
    }
  },

  setVisualizerEnabled: async (enabled) => {
    set({ visualizerEnabled: enabled });
    if (isTauriRuntime()) {
      await get().updateSetting('visualizer_enabled', enabled ? 'true' : 'false');
    }
  },

  setVisualizerMode: async (mode) => {
    set({ visualizerMode: mode });
    if (isTauriRuntime()) {
      await get().updateSetting('visualizer_mode', mode);
    }
  },
}));
