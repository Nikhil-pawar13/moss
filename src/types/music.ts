export type AudioFormatBadge = 'MP3' | 'WAV' | 'FLAC';

export type NavRoute =
  | 'home'
  | 'library'
  | 'albums'
  | 'artists'
  | 'playlists'
  | 'favourites'
  | 'settings';

export type PanelId = 'home' | 'library' | 'albums' | 'artists' | 'playlists' | 'settings';

export type StageMode = 'ruins' | 'bars' | 'wave' | 'matrix' | 'still';

export type RepeatMode = 'off' | 'all' | 'one';

export type PlaybackStatus = 'stopped' | 'loading' | 'playing' | 'paused';

export interface Track {
  id: number;
  libraryRootId: number | null;
  providerId: string;
  externalId: string | null;
  path: string;
  title: string;
  artistId: number | null;
  artistName: string | null;
  albumId: number | null;
  albumTitle: string | null;
  trackNumber: number | null;
  discNumber: number | null;
  year: number | null;
  genre: string | null;
  durationMs: number;
  sampleRate: number | null;
  bitrateKbps: number | null;
  format: string | null;
  artworkThumbPath: string | null;
  artworkLargePath: string | null;
  dominantHex: string | null;
  accentHex: string | null;
  replaygainTrackDb: number | null;
  lyricsPath: string | null;
  createdAt: number;
}

export interface TrackQuery {
  sortBy?: 'title' | 'artist' | 'album' | 'duration' | 'year' | 'added';
  sortDir?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

export interface AlbumSummary {
  id: number;
  title: string;
  artistId: number | null;
  artistName: string | null;
  year: number | null;
  trackCount: number;
  totalDurationMs: number;
  artworkThumbPath: string | null;
  artworkLargePath: string | null;
  dominantHex: string | null;
  accentHex: string | null;
  createdAt: number;
}

export interface ArtistSummary {
  id: number;
  name: string;
  albumCount: number;
  trackCount: number;
  artworkThumbPath: string | null;
  dominantHex: string | null;
}

export interface LibraryStats {
  trackCount: number;
  albumCount: number;
  artistCount: number;
  rootCount: number;
}

export interface LibraryRoot {
  id: number;
  path: string;
  label: string | null;
  enabled: boolean;
  trackCount: number;
  lastScannedAt: number | null;
  createdAt: number;
}

export interface ScanProgress {
  scanned: number;
  total: number;
  added: number;
  updated: number;
  removed: number;
  skipped: number;
}

export interface ScanSummary {
  rootsScanned: number;
  scanned: number;
  total: number;
  added: number;
  updated: number;
  removed: number;
  skipped: number;
  durationMs: number;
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
  mprisBusName: string;
  mprisActive: boolean;
}

export type AppErrorCode =
  | 'IO_ERROR'
  | 'DB_ERROR'
  | 'PATH_ERROR'
  | 'VALIDATION_ERROR'
  | 'NOT_FOUND'
  | 'NOT_IMPLEMENTED'
  | 'STATE_ERROR'
  | 'SCAN_IN_PROGRESS'
  | 'METADATA_ERROR'
  | 'ARTWORK_ERROR'
  | 'WATCHER_ERROR'
  | 'AUDIO_ERROR'
  | 'SERIALIZATION_ERROR'
  | 'IPC_UNAVAILABLE'
  | 'UNKNOWN_ERROR';

export interface AppErrorPayload {
  code: AppErrorCode;
  message: string;
}

export interface PlaybackStatePayload {
  currentTrack: Track | null;
  status: PlaybackStatus;
  volume: number;
  muted: boolean;
  shuffleEnabled: boolean;
  repeatMode: RepeatMode;
  currentIndex: number | null;
  sourceContext: string | null;
}

export interface PlaybackPositionPayload {
  positionMs: number;
  durationMs: number;
}

export interface PlaybackQueuePayload {
  items: Track[];
  currentIndex: number | null;
}

export interface PlaybackErrorPayload {
  code: string;
  message: string;
  trackId: number | null;
}

export interface PlaybackSnapshot {
  state: PlaybackStatePayload;
  position: PlaybackPositionPayload;
  queue: PlaybackQueuePayload;
}

export interface PlaylistSummary {
  id: number;
  name: string;
  description: string | null;
  trackCount: number;
  totalDurationMs: number;
  coverPaths: string[];
  createdAt: number;
  updatedAt: number;
}

export interface PlaylistTrackItem {
  position: number;
  addedAt: number;
  track: Track;
}

export interface MostPlayedTrack {
  track: Track;
  playCount: number;
  lastPlayedAt: number;
}

export type SortColumn = 'title' | 'artist' | 'album' | 'duration' | 'added';
export type SortDirection = 'asc' | 'desc';

export type VisualizerMode = 'bars' | 'wave' | 'matrix';

export interface VisualizerFrame {
  bands: number[];
  peaks: number[];
  waveform: number[];
}
