import type { AudioFormatBadge } from '@/types/music';

/**
 * Formats a duration in seconds as `MM:SS` (matches legacy Moss formatting).
 */
export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Detects a supported audio format badge (`MP3`, `WAV`, `FLAC`) from a
 * filename, path, or MIME type string. Returns `null` for unsupported formats.
 */
export function detectFormatBadge(filenameOrMime: string): AudioFormatBadge | null {
  const lower = filenameOrMime.trim().toLowerCase();
  if (!lower) return null;

  if (lower.includes('mp3') || lower.includes('mpeg')) return 'MP3';
  if (lower.includes('flac')) return 'FLAC';
  if (lower.includes('wav')) return 'WAV';
  return null;
}
