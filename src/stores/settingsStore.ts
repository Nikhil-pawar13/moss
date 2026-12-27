import { create } from 'zustand';
import { getAppInfo, getSettings, IpcError, isTauriRuntime, setSetting } from '@/lib/ipc';
import { applyThemePreset, DEFAULT_THEME_ID, resolveThemePreset, type ThemeId } from '@/lib/themes';
import type { AppInfo, SettingsMap, StageMode, VisualizerMode } from '@/types/music';

interface SettingsState {
  appInfo: AppInfo | null;
  settings: SettingsMap;
  themeAccent: ThemeId;
  stageMode: StageMode;
  visualizerEnabled: boolean;
  visualizerMode: VisualizerMode;
  visualizerParticles: boolean;
  ipcAvailable: boolean;
  isLoading: boolean;
  isSaving: boolean;
  error: string | null;
  lastSavedKey: string | null;
  hydrate: () => Promise<void>;
  loadAppInfo: () => Promise<void>;
  loadSettings: () => Promise<void>;
  updateSetting: (key: string, value: string) => Promise<boolean>;
  setThemeAccent: (theme: ThemeId) => Promise<void>;
  setStageMode: (mode: StageMode) => Promise<void>;
  setVisualizerEnabled: (enabled: boolean) => Promise<void>;
  setVisualizerMode: (mode: VisualizerMode) => Promise<void>;
  setVisualizerParticles: (enabled: boolean) => Promise<void>;
}

function parseStageMode(value: string | undefined): StageMode {
  if (
    value === 'ruins' ||
    value === 'bars' ||
    value === 'wave' ||
    value === 'matrix' ||
    value === 'still'
  ) {
    return value;
  }
  return 'ruins';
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
  themeAccent: DEFAULT_THEME_ID,
  stageMode: 'ruins',
  visualizerEnabled: false,
  visualizerMode: 'bars',
  visualizerParticles: true,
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
      const preset = applyThemePreset(settings.theme_accent);
      set({
        appInfo,
        settings,
        themeAccent: preset.id,
        stageMode: parseStageMode(settings.stage_mode),
        visualizerEnabled: settings.visualizer_enabled === 'true',
        visualizerMode: parseVisualizerMode(settings.visualizer_mode),
        visualizerParticles: settings.visualizer_particles !== 'false',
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
      const preset = applyThemePreset(settings.theme_accent);
      set({
        settings,
        themeAccent: preset.id,
        visualizerEnabled: settings.visualizer_enabled === 'true',
        visualizerMode: parseVisualizerMode(settings.visualizer_mode),
        visualizerParticles: settings.visualizer_particles !== 'false',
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
      const nextTheme =
        entry.key === 'theme_accent'
          ? applyThemePreset(entry.value).id
          : get().themeAccent;
      set((state) => ({
        settings: { ...state.settings, [entry.key]: entry.value },
        themeAccent: nextTheme,
        visualizerEnabled:
          entry.key === 'visualizer_enabled' ? entry.value === 'true' : state.visualizerEnabled,
        visualizerMode:
          entry.key === 'visualizer_mode'
            ? parseVisualizerMode(entry.value)
            : state.visualizerMode,
        visualizerParticles:
          entry.key === 'visualizer_particles'
            ? entry.value !== 'false'
            : state.visualizerParticles,
        isSaving: false,
        lastSavedKey: entry.key,
      }));
      return true;
    } catch (error: unknown) {
      set({ error: formatIpcError(error), isSaving: false });
      return false;
    }
  },

  setThemeAccent: async (theme) => {
    const preset = resolveThemePreset(theme);
    applyThemePreset(preset.id);
    set({
      themeAccent: preset.id,
      settings: { ...get().settings, theme_accent: preset.id },
    });
    if (isTauriRuntime()) {
      await get().updateSetting('theme_accent', preset.id);
    }
  },

  setStageMode: async (mode) => {
    set({ stageMode: mode });
    if (isTauriRuntime()) {
      await get().updateSetting('stage_mode', mode);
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

  setVisualizerParticles: async (enabled) => {
    set({
      visualizerParticles: enabled,
      settings: { ...get().settings, visualizer_particles: enabled ? 'true' : 'false' },
    });
    if (isTauriRuntime()) {
      await get().updateSetting('visualizer_particles', enabled ? 'true' : 'false');
    }
  },
}));
