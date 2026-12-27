export type ThemeId = 'coral' | 'ash' | 'sage';

export interface ThemePreset {
  id: ThemeId;
  label: string;
  primary: string;
  secondary: string;
  softBg: string;
  border: string;
}

export const DEFAULT_THEME_ID: ThemeId = 'coral';

export const THEME_PRESETS: Readonly<Record<ThemeId, ThemePreset>> = {
  coral: {
    id: 'coral',
    label: 'Coral',
    primary: '#FF4E6B',
    secondary: '#FA243C',
    softBg: 'rgba(255, 78, 107, 0.12)',
    border: 'rgba(255, 78, 107, 0.45)',
  },
  ash: {
    id: 'ash',
    label: 'Ash Mono',
    primary: '#D4D8E2',
    secondary: '#8F97A6',
    softBg: 'rgba(212, 216, 226, 0.11)',
    border: 'rgba(212, 216, 226, 0.40)',
  },
  sage: {
    id: 'sage',
    label: 'Moss Sage',
    primary: '#82B378',
    secondary: '#5A8C50',
    softBg: 'rgba(130, 179, 120, 0.12)',
    border: 'rgba(130, 179, 120, 0.45)',
  },
};

export const THEME_PRESET_LIST: ReadonlyArray<ThemePreset> = [
  THEME_PRESETS.coral,
  THEME_PRESETS.ash,
  THEME_PRESETS.sage,
];

/** Resolves a persisted `theme_accent` string to a valid preset, defaulting to `coral`. */
export function resolveThemePreset(id: string | null | undefined): ThemePreset {
  if (id === 'coral' || id === 'ash' || id === 'sage') {
    return THEME_PRESETS[id];
  }
  return THEME_PRESETS[DEFAULT_THEME_ID];
}

/** Applies the active theme preset's CSS custom properties to `document.documentElement`. */
export function applyThemePreset(id: string | null | undefined): ThemePreset {
  const preset = resolveThemePreset(id);
  if (typeof document !== 'undefined' && document.documentElement) {
    const rootStyle = document.documentElement.style;
    rootStyle.setProperty('--accent-primary', preset.primary);
    rootStyle.setProperty('--accent-secondary', preset.secondary);
    rootStyle.setProperty('--accent-soft', preset.softBg);
    rootStyle.setProperty('--accent-border', preset.border);
  }
  return preset;
}
