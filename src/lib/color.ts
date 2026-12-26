export const DEFAULT_ACCENT_HEX = '#FF4E6B';
export const DEFAULT_SECONDARY_HEX = '#FA243C';

const BASE_BG_RGB: readonly [number, number, number] = [10, 10, 12]; // #0A0A0C
const MIN_TEXT_CONTRAST = 4.5;

export type RgbTuple = readonly [number, number, number];

export interface StagePalette {
  /** Ultra-dark atmospheric sky tint (relative luminance strictly <= 0.12). */
  skyDeep: string;
  /** Muted desaturated architectural monolith tone (relative luminance in [0.14, 0.22]). */
  ruinMid: string;
  /** Crisp saturation-clamped rim/mote accent (>= 4.5:1 contrast against #0A0A0C). */
  signalAccent: string;
}

export function parseHex(hex: string | null | undefined): RgbTuple | null {
  if (!hex) return null;
  const trimmed = hex.trim().replace(/^#/, '');
  if (/^[0-9a-fA-F]{3}$/.test(trimmed)) {
    const r = parseInt(trimmed[0] + trimmed[0], 16);
    const g = parseInt(trimmed[1] + trimmed[1], 16);
    const b = parseInt(trimmed[2] + trimmed[2], 16);
    return [r, g, b];
  }
  if (/^[0-9a-fA-F]{6}$/.test(trimmed)) {
    const r = parseInt(trimmed.slice(0, 2), 16);
    const g = parseInt(trimmed.slice(2, 4), 16);
    const b = parseInt(trimmed.slice(4, 6), 16);
    return [r, g, b];
  }
  return null;
}

export function rgbToHex([r, g, b]: RgbTuple): string {
  const toHex = (n: number) =>
    Math.round(Math.min(255, Math.max(0, n)))
      .toString(16)
      .padStart(2, '0')
      .toUpperCase();
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function srgbChannelToLinear(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
}

export function relativeLuminance([r, g, b]: RgbTuple): number {
  return (
    0.2126 * srgbChannelToLinear(r) +
    0.7152 * srgbChannelToLinear(g) +
    0.0722 * srgbChannelToLinear(b)
  );
}

export function contrastRatio(a: RgbTuple, b: RgbTuple): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function mixRgb(a: RgbTuple, b: RgbTuple, t: number): RgbTuple {
  return [
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t,
  ];
}

function saturation([r, g, b]: RgbTuple): number {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  return max === 0 ? 0 : (max - min) / max;
}

function desaturate(rgb: RgbTuple, amount: number): RgbTuple {
  const gray = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
  return mixRgb(rgb, [gray, gray, gray], Math.min(1, Math.max(0, amount)));
}

function scaleToLuminance(rgb: RgbTuple, targetMin: number, targetMax: number): RgbTuple {
  let candidate: RgbTuple = rgb;
  // Darken if above targetMax
  for (let i = 0; i < 24 && relativeLuminance(candidate) > targetMax; i += 1) {
    candidate = mixRgb(candidate, BASE_BG_RGB, 0.2);
  }
  // Lift if below targetMin
  for (let i = 0; i < 24 && relativeLuminance(candidate) < targetMin; i += 1) {
    candidate = mixRgb(candidate, [220, 220, 228], 0.14);
  }
  return candidate;
}

/**
 * Returns a restrained ambient surface tint derived from artwork dominant color.
 * Rejects invalid, near-black, pure white, or washed-out colors back to `fallback`.
 */
export function clampSurfaceTint(
  hex: string | null | undefined,
  fallback: string = DEFAULT_ACCENT_HEX,
): string {
  const rgb = parseHex(hex);
  if (!rgb) return fallback;

  const luma = relativeLuminance(rgb);
  const sat = saturation(rgb);
  if (luma < 0.02 || luma > 0.88 || sat < 0.12) {
    return fallback;
  }

  const adjusted = luma > 0.55 ? mixRgb(rgb, BASE_BG_RGB, 0.35) : rgb;
  return rgbToHex(adjusted);
}

/**
 * Returns a crisp UI accent guaranteed to maintain >= 4.5:1 contrast against `#0A0A0C`.
 * Falls back cleanly on invalid, pure black, or near-white monochrome inputs.
 */
export function ensureContrastAccent(
  hex: string | null | undefined,
  fallback: string = DEFAULT_ACCENT_HEX,
): string {
  const rgb = parseHex(hex);
  if (!rgb) return fallback;

  const luma = relativeLuminance(rgb);
  const sat = saturation(rgb);
  if (luma < 0.015 || (luma > 0.88 && sat < 0.12)) {
    return fallback;
  }

  let candidate = rgb;
  for (let i = 0; i < 12 && contrastRatio(candidate, BASE_BG_RGB) < MIN_TEXT_CONTRAST; i += 1) {
    candidate = mixRgb(candidate, [242, 240, 236], 0.18);
  }

  if (relativeLuminance(candidate) > 0.78) {
    candidate = mixRgb(candidate, BASE_BG_RGB, 0.18);
  }

  return rgbToHex(candidate);
}

/**
 * Deterministic 3-stop palette quantization for the 320x180 Moss Ruins stage.
 * Produces contrast-safe, non-disco tones strictly clamped to:
 * - `skyDeep`: luminance <= 0.12
 * - `ruinMid`: desaturated architectural tone with luminance in [0.14, 0.22]
 * - `signalAccent`: crisp saturation-clamped accent (>= 4.5:1 contrast vs #0A0A0C)
 */
export function deriveStagePalette(
  dominantHex?: string | null,
  accentHex?: string | null,
): StagePalette {
  const domRgb = parseHex(dominantHex);
  const accRgb = parseHex(accentHex);

  const isUsable = (rgb: RgbTuple | null): rgb is RgbTuple => {
    if (!rgb) return false;
    const luma = relativeLuminance(rgb);
    const sat = saturation(rgb);
    return luma >= 0.015 && !(luma > 0.9 && sat < 0.12);
  };

  const baseSource = isUsable(domRgb) ? domRgb : [255, 78, 107] as const;
  const accentSource = isUsable(accRgb)
    ? accRgb
    : isUsable(domRgb)
      ? domRgb
      : [255, 78, 107] as const;

  // 1. skyDeep: heavily tinted obsidian, strictly luminance <= 0.12
  const tintedSky = mixRgb(BASE_BG_RGB, desaturate(baseSource, 0.45), 0.18);
  const skyDeep = rgbToHex(scaleToLuminance(tintedSky, 0.008, 0.10));

  // 2. ruinMid: muted desaturated architectural slate, strictly luminance [0.14, 0.22]
  const rawMid = mixRgb([46, 46, 56], desaturate(baseSource, 0.72), 0.25);
  const ruinMid = rgbToHex(scaleToLuminance(rawMid, 0.145, 0.215));

  // 3. signalAccent: desaturate extreme neon slightly, ensure >= 4.5:1 contrast vs #0A0A0C
  const satClamped =
    saturation(accentSource) > 0.82 ? desaturate(accentSource, 0.22) : accentSource;
  let signalCandidate = ensureContrastAccent(rgbToHex(satClamped), DEFAULT_ACCENT_HEX);
  const sigRgb = parseHex(signalCandidate) ?? [255, 78, 107] as const;
  if (contrastRatio(sigRgb, BASE_BG_RGB) < MIN_TEXT_CONTRAST) {
    signalCandidate = DEFAULT_ACCENT_HEX;
  }

  return {
    skyDeep,
    ruinMid,
    signalAccent: signalCandidate,
  };
}
