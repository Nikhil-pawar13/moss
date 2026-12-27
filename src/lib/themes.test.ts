import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyThemePreset,
  DEFAULT_THEME_ID,
  resolveThemePreset,
  THEME_PRESETS,
} from '@/lib/themes';

describe('theme presets', () => {
  beforeEach(() => {
    document.documentElement.removeAttribute('style');
  });

  it('resolves coral, ash, sage and falls back to coral for missing or unknown keys', () => {
    expect(DEFAULT_THEME_ID).toBe('coral');
    expect(resolveThemePreset('coral')).toEqual(THEME_PRESETS.coral);
    expect(resolveThemePreset('ash')).toEqual(THEME_PRESETS.ash);
    expect(resolveThemePreset('sage')).toEqual(THEME_PRESETS.sage);
    expect(resolveThemePreset(undefined)).toEqual(THEME_PRESETS.coral);
    expect(resolveThemePreset(null)).toEqual(THEME_PRESETS.coral);
    expect(resolveThemePreset('neon-disco')).toEqual(THEME_PRESETS.coral);
  });

  it('applies CSS custom properties to documentElement immediately', () => {
    const applied = applyThemePreset('sage');
    expect(applied.id).toBe('sage');
    const style = document.documentElement.style;
    expect(style.getPropertyValue('--accent-primary')).toBe('#82B378');
    expect(style.getPropertyValue('--accent-secondary')).toBe('#5A8C50');
    expect(style.getPropertyValue('--accent-soft')).toBe('rgba(130, 179, 120, 0.12)');
    expect(style.getPropertyValue('--accent-border')).toBe('rgba(130, 179, 120, 0.45)');

    applyThemePreset('invalid');
    expect(style.getPropertyValue('--accent-primary')).toBe('#FF4E6B');
    expect(style.getPropertyValue('--accent-secondary')).toBe('#FA243C');
  });
});
