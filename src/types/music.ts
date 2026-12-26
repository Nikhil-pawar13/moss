export type AudioFormatBadge = 'MP3' | 'WAV' | 'FLAC';

export type NavRoute =
  | 'home'
  | 'library'
  | 'albums'
  | 'artists'
  | 'playlists'
  | 'favourites'
  | 'settings';

export type RepeatMode = 'off' | 'all' | 'one';

export type PlaybackStatus = 'stopped' | 'loading' | 'playing' | 'paused';

export interface Track {
  id: number;
  providerId: string;
  externalId: string | null;
  path: string;
  title: string;
  artistName: string | null;
  albumTitle: string | null;
  durationMs: number;
  format: AudioFormatBadge | null;
  replaygainTrackDb: number | null;
  lyricsPath: string | null;
}

export interface LibraryRoot {
  id: number;
  path: string;
  label: string | null;
  enabled: boolean;
  lastScannedAt: number | null;
  createdAt: number;
}

export interface SettingEntry {
  key: string;
  value: string;
  updatedAt: number;
}

export type SettingsMap = Record<string, string>;

export interface AppInfo {
  name: string;
  version: string;
  platform: string;
  dataDir: string;
  cacheDir: string;
  configDir: string;
  dbPath: string;
  schemaVersion: number;
  supportedFormats: string[];
}

export type AppErrorCode =
  | 'IO_ERROR'
  | 'DB_ERROR'
  | 'PATH_ERROR'
  | 'VALIDATION_ERROR'
  | 'NOT_IMPLEMENTED'
  | 'STATE_ERROR'
  | 'SERIALIZATION_ERROR'
  | 'IPC_UNAVAILABLE'
  | 'UNKNOWN_ERROR';

export interface AppErrorPayload {
  code: AppErrorCode;
  message: string;
}
