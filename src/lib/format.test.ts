import { describe, expect, it } from 'vitest';
import { detectFormatBadge, formatDuration } from '@/lib/format';

describe('formatDuration', () => {
  it('formats whole seconds as zero-padded MM:SS', () => {
    expect(formatDuration(0)).toBe('00:00');
    expect(formatDuration(7)).toBe('00:07');
    expect(formatDuration(65)).toBe('01:05');
    expect(formatDuration(612)).toBe('10:12');
  });

  it('floors fractional seconds', () => {
    expect(formatDuration(59.9)).toBe('00:59');
    expect(formatDuration(125.4)).toBe('02:05');
  });

  it('returns 00:00 for negative or non-finite values', () => {
    expect(formatDuration(-5)).toBe('00:00');
    expect(formatDuration(Number.NaN)).toBe('00:00');
    expect(formatDuration(Number.POSITIVE_INFINITY)).toBe('00:00');
  });
});

describe('detectFormatBadge', () => {
  it('detects supported MP3, WAV, and FLAC formats', () => {
    expect(detectFormatBadge('/music/track.mp3')).toBe('MP3');
    expect(detectFormatBadge('audio/mpeg')).toBe('MP3');
    expect(detectFormatBadge('/music/track.FLAC')).toBe('FLAC');
    expect(detectFormatBadge('audio/flac')).toBe('FLAC');
    expect(detectFormatBadge('/music/track.wav')).toBe('WAV');
    expect(detectFormatBadge('audio/wav')).toBe('WAV');
  });

  it('returns null for unsupported or empty inputs', () => {
    expect(detectFormatBadge('')).toBeNull();
    expect(detectFormatBadge('/music/track.ogg')).toBeNull();
    expect(detectFormatBadge('/music/track.opus')).toBeNull();
    expect(detectFormatBadge('/music/track.m4a')).toBeNull();
    expect(detectFormatBadge('audio/aac')).toBeNull();
  });
});
