import { describe, expect, it } from 'vitest';
import {
  clampSurfaceTint,
  contrastRatio,
  DEFAULT_ACCENT_HEX,
  deriveStagePalette,
  ensureContrastAccent,
  parseHex,
  relativeLuminance,
} from '@/lib/color';

const BG_OBSIDIAN: [number, number, number] = [10, 10, 12];

describe('color contrast and clamping utilities', () => {
  it('parses 3-digit and 6-digit hex strings and rejects invalid input', () => {
    expect(parseHex('#FF4E6B')).toEqual([255, 78, 107]);
    expect(parseHex('#f0a')).toEqual([255, 0, 170]);
    expect(parseHex('112233')).toEqual([17, 34, 51]);
    expect(parseHex('')).toBeNull();
    expect(parseHex('not-a-color')).toBeNull();
    expect(parseHex(null)).toBeNull();
  });

  it('clamps pure white, pure black, monochrome, and invalid surface tints to fallback', () => {
    expect(clampSurfaceTint('#FFFFFF')).toBe(DEFAULT_ACCENT_HEX);
    expect(clampSurfaceTint('#000000')).toBe(DEFAULT_ACCENT_HEX);
    expect(clampSurfaceTint('#808080')).toBe(DEFAULT_ACCENT_HEX);
    expect(clampSurfaceTint('invalid')).toBe(DEFAULT_ACCENT_HEX);
    expect(clampSurfaceTint(null, '#009DDC')).toBe('#009DDC');
  });

  it('preserves saturated mid-range artwork colors for ambient washes', () => {
    const tint = clampSurfaceTint('#2A6CE0');
    expect(tint).not.toBe(DEFAULT_ACCENT_HEX);
    expect(parseHex(tint)).not.toBeNull();
  });

  it('ensures extracted UI accents meet >= 4.5:1 contrast against #0A0A0C', () => {
    // Very dark blue should be lifted so it reads cleanly on obsidian.
    const lifted = ensureContrastAccent('#142060');
    const liftedRgb = parseHex(lifted);
    expect(liftedRgb).not.toBeNull();
    expect(contrastRatio(liftedRgb!, BG_OBSIDIAN)).toBeGreaterThanOrEqual(4.5);

    // Pure white / pure black / invalid inputs fall back to Coral Pink.
    expect(ensureContrastAccent('#FFFFFF')).toBe(DEFAULT_ACCENT_HEX);
    expect(ensureContrastAccent('#000000')).toBe(DEFAULT_ACCENT_HEX);
    expect(ensureContrastAccent('???')).toBe(DEFAULT_ACCENT_HEX);

    // Already-bright saturated color remains contrast-safe.
    const safeCoral = ensureContrastAccent('#FF4E6B');
    expect(contrastRatio(parseHex(safeCoral)!, BG_OBSIDIAN)).toBeGreaterThanOrEqual(4.5);
  });

  it('derives strictly luminance-clamped 3-stop stage palettes for all edge inputs', () => {
    const cases: Array<[string | null | undefined, string | null | undefined]> = [
      ['#FFFFFF', '#FFFFFF'],
      ['#000000', '#000000'],
      ['#00FF00', '#FF00FF'],
      ['invalid', '???'],
      [null, undefined],
      ['#1F4E8C', '#E06040'],
    ];

    for (const [dom, acc] of cases) {
      const palette = deriveStagePalette(dom, acc);
      const skyRgb = parseHex(palette.skyDeep);
      const midRgb = parseHex(palette.ruinMid);
      const sigRgb = parseHex(palette.signalAccent);

      expect(skyRgb).not.toBeNull();
      expect(midRgb).not.toBeNull();
      expect(sigRgb).not.toBeNull();

      const skyLuma = relativeLuminance(skyRgb!);
      const midLuma = relativeLuminance(midRgb!);

      expect(skyLuma).toBeLessThanOrEqual(0.12);
      expect(midLuma).toBeGreaterThanOrEqual(0.14);
      expect(midLuma).toBeLessThanOrEqual(0.22);
      expect(contrastRatio(sigRgb!, BG_OBSIDIAN)).toBeGreaterThanOrEqual(4.5);
    }

    // Invalid/null inputs deterministically fall back identically.
    expect(deriveStagePalette(null, null)).toEqual(deriveStagePalette('zzz', 'not-hex'));
  });
});
