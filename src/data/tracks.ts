export type AudioFormatBadge =
  | 'MP3'
  | 'WAV'
  | 'OGG'
  | 'FLAC'
  | 'M4A'
  | 'OPUS'
  | 'AAC'
  | 'SYNTH'
  | 'ARCHIVE'
  | 'QZ'
  | 'AUD';

export type RadioDspMode = 'direct' | 'shortwave' | 'hall' | 'cassette';

export interface RadioDspMeta {
  id: RadioDspMode;
  freq: string;
  label: string;
  shortLabel: string;
  desc: string;
}

export const RADIO_DSP_MODES: RadioDspMeta[] = [
  {
    id: 'direct',
    freq: '98.4 MHz',
    label: 'DIRECT TAPE',
    shortLabel: 'DIRECT',
    desc: 'Bypass filters; crisp full-range playback',
  },
  {
    id: 'shortwave',
    freq: '101.2 MHz',
    label: 'SHORTWAVE QZ',
    shortLabel: 'SHORTWAVE',
    desc: '320Hz-3kHz bandpass + soft tube clipping',
  },
  {
    id: 'hall',
    freq: '104.7 MHz',
    label: 'FLOODED HALL',
    shortLabel: 'HALL',
    desc: 'Algorithmic stereo reverb + 0.94x drift',
  },
  {
    id: 'cassette',
    freq: '108.0 MHz',
    label: 'DAMAGED CASSETTE',
    shortLabel: 'CASSETTE',
    desc: '4.2kHz warm rolloff + LFO wow/flutter',
  },
];

export interface ManifestEntry {
  id: string;
  title: string;
  artist: string;
  album?: string;
  file: string;
  duration?: number | string;
  cover?: string;
}

export interface Track {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  duration: string;
  mimeType: string;
  fileSize: number;
  addedAt: number;
  isBuiltIn: boolean;
  sourceKind: 'archive' | 'synth' | 'local' | 'room';
  formatBadge: AudioFormatBadge;
  blob?: Blob;
  streamUrl?: string;
  remoteUrl?: string;
  storagePath?: string;
  uploadedBy?: string;
  isRoomTrack?: boolean;
  coverBlob?: Blob;
  coverUrl?: string;
}

export function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00';
  const total = Math.floor(seconds);
  const mins = Math.floor(total / 60);
  const secs = total % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function parseDurationInput(value?: number | string): number {
  if (typeof value === 'number' && Number.isFinite(value) && value >= 0) {
    return value;
  }
  if (typeof value === 'string') {
    const parts = value.split(':').map((p) => Number(p.trim()));
    if (parts.length === 2 && parts.every((n) => Number.isFinite(n) && n >= 0)) {
      return parts[0] * 60 + parts[1];
    }
    const asNum = Number(value);
    if (Number.isFinite(asNum) && asNum >= 0) return asNum;
  }
  return 0;
}

export function detectFormatBadge(filenameOrMime: string, isSynth = false): AudioFormatBadge {
  if (isSynth) return 'SYNTH';
  const lower = filenameOrMime.toLowerCase();
  if (lower.includes('mp3') || lower.includes('mpeg')) return 'MP3';
  if (lower.includes('flac')) return 'FLAC';
  if (lower.includes('opus')) return 'OPUS';
  if (lower.includes('ogg')) return 'OGG';
  if (lower.includes('wav')) return 'WAV';
  if (lower.includes('m4a') || lower.includes('mp4')) return 'M4A';
  if (lower.includes('aac')) return 'AAC';
  return 'AUD';
}
