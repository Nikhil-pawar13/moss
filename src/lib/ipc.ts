import { Channel, convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AlbumSummary,
  AppErrorCode,
  AppErrorPayload,
  AppInfo,
  ArtistSummary,
  LibraryRoot,
  LibraryStats,
  MostPlayedTrack,
  PlaybackErrorPayload,
  PlaybackPositionPayload,
  PlaybackQueuePayload,
  PlaybackSnapshot,
  PlaybackStatePayload,
  PlaylistSummary,
  PlaylistTrackItem,
  RepeatMode,
  ScanProgress,
  ScanSummary,
  SettingEntry,
  SettingsMap,
  Track,
  TrackQuery,
  VisualizerFrame,
} from '@/types/music';

const VALID_ERROR_CODES: ReadonlySet<string> = new Set<AppErrorCode>([
  'IO_ERROR',
  'DB_ERROR',
  'PATH_ERROR',
  'VALIDATION_ERROR',
  'NOT_FOUND',
  'NOT_IMPLEMENTED',
  'STATE_ERROR',
  'SCAN_IN_PROGRESS',
  'METADATA_ERROR',
  'ARTWORK_ERROR',
  'WATCHER_ERROR',
  'AUDIO_ERROR',
  'SERIALIZATION_ERROR',
  'IPC_UNAVAILABLE',
  'UNKNOWN_ERROR',
]);

export class IpcError extends Error {
  public readonly code: AppErrorCode;

  constructor(payload: AppErrorPayload) {
    super(payload.message);
    this.name = 'IpcError';
    this.code = payload.code;
  }
}

interface TauriWindow extends Window {
  __TAURI_INTERNALS__?: unknown;
}

export function isTauriRuntime(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof (window as TauriWindow).__TAURI_INTERNALS__ !== 'undefined'
  );
}

export function toAssetUrl(path: string | null | undefined): string | null {
  if (!path || !isTauriRuntime()) return null;
  return convertFileSrc(path);
}

function isAppErrorPayload(value: unknown): value is AppErrorPayload {
  if (typeof value !== 'object' || value === null) return false;
  const record = value as Record<string, unknown>;
  return (
    typeof record.code === 'string' &&
    VALID_ERROR_CODES.has(record.code) &&
    typeof record.message === 'string'
  );
}

function normalizeError(error: unknown): IpcError {
  if (error instanceof IpcError) return error;
  if (isAppErrorPayload(error)) return new IpcError(error);
  if (error instanceof Error) {
    return new IpcError({ code: 'UNKNOWN_ERROR', message: error.message });
  }
  return new IpcError({ code: 'UNKNOWN_ERROR', message: String(error) });
}

async function callCommand<TResult, TArgs extends Record<string, unknown> = Record<string, never>>(
  command: string,
  args?: TArgs,
): Promise<TResult> {
  if (!isTauriRuntime()) {
    throw new IpcError({
      code: 'IPC_UNAVAILABLE',
      message: `Tauri runtime unavailable while invoking '${command}'`,
    });
  }

  try {
    return await invoke<TResult>(command, args);
  } catch (error: unknown) {
    throw normalizeError(error);
  }
}

export function getAppInfo(): Promise<AppInfo> {
  return callCommand<AppInfo>('get_app_info');
}

export function getSettings(): Promise<SettingsMap> {
  return callCommand<SettingsMap>('get_settings');
}

export function setSetting(key: string, value: string): Promise<SettingEntry> {
  return callCommand<SettingEntry, { key: string; value: string }>('set_setting', { key, value });
}

export function getLibraryRoots(): Promise<LibraryRoot[]> {
  return callCommand<LibraryRoot[]>('get_library_roots');
}

export function addLibraryRoot(path: string): Promise<LibraryRoot> {
  return callCommand<LibraryRoot, { path: string }>('add_library_root', { path });
}

export function removeLibraryRoot(id: number): Promise<void> {
  return callCommand<void, { id: number }>('remove_library_root', { id });
}

export function scanLibrary(): Promise<void> {
  return callCommand<void>('scan_library');
}

export function getTracks(query?: TrackQuery): Promise<Track[]> {
  return callCommand<Track[], { query?: TrackQuery }>('get_tracks', { query });
}

export function getAlbums(): Promise<AlbumSummary[]> {
  return callCommand<AlbumSummary[]>('get_albums');
}

export function getAlbumTracks(albumId: number): Promise<Track[]> {
  return callCommand<Track[], { albumId: number }>('get_album_tracks', { albumId });
}

export function getArtists(): Promise<ArtistSummary[]> {
  return callCommand<ArtistSummary[]>('get_artists');
}

export function getArtistTracks(artistId: number): Promise<Track[]> {
  return callCommand<Track[], { artistId: number }>('get_artist_tracks', { artistId });
}

export function searchLibrary(query: string): Promise<Track[]> {
  return callCommand<Track[], { query: string }>('search_library', { query });
}

export function getLibraryStats(): Promise<LibraryStats> {
  return callCommand<LibraryStats>('get_library_stats');
}

export async function onLibraryScanProgress(
  handler: (progress: ScanProgress) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<ScanProgress>('library:scan-progress', (event) => handler(event.payload));
}

export async function onLibraryScanComplete(
  handler: (summary: ScanSummary) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<ScanSummary>('library:scan-complete', (event) => handler(event.payload));
}

export async function onLibraryUpdated(handler: () => void): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<unknown>('library:updated', () => handler());
}

// --- Phase 3: Playback IPC commands & events ---

export function getPlaybackSnapshot(): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot>('get_playback_snapshot');
}

export function playTrack(trackId: number): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot, { trackId: number }>('play_track', { trackId });
}

export function playContext(
  trackIds: number[],
  startIndex: number,
  sourceContext?: string,
): Promise<PlaybackSnapshot> {
  return callCommand<
    PlaybackSnapshot,
    { trackIds: number[]; startIndex: number; sourceContext?: string }
  >('play_context', { trackIds, startIndex, sourceContext });
}

export function togglePlayback(): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot>('toggle_playback');
}

export function pausePlayback(): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot>('pause_playback');
}

export function resumePlayback(): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot>('resume_playback');
}

export function nextTrack(): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot>('next_track');
}

export function previousTrack(): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot>('previous_track');
}

export function seekPlayback(positionMs: number): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot, { positionMs: number }>('seek_playback', { positionMs });
}

export function setVolume(volume: number): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot, { volume: number }>('set_volume', { volume });
}

export function toggleMute(): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot>('toggle_mute');
}

export function setShuffle(enabled: boolean): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot, { enabled: boolean }>('set_shuffle', { enabled });
}

export function setRepeat(mode: RepeatMode): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot, { mode: RepeatMode }>('set_repeat', { mode });
}

export function enqueueNext(trackId: number): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot, { trackId: number }>('enqueue_next', { trackId });
}

export function enqueueEnd(trackId: number): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot, { trackId: number }>('enqueue_end', { trackId });
}

export function removeQueueItem(index: number): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot, { index: number }>('remove_queue_item', { index });
}

export function reorderQueue(fromIndex: number, toIndex: number): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot, { fromIndex: number; toIndex: number }>('reorder_queue', {
    fromIndex,
    toIndex,
  });
}

export function clearQueue(): Promise<PlaybackSnapshot> {
  return callCommand<PlaybackSnapshot>('clear_queue');
}

export async function onPlaybackStateChanged(
  handler: (payload: PlaybackStatePayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<PlaybackStatePayload>('playback:state-changed', (event) => handler(event.payload));
}

export async function onPlaybackPosition(
  handler: (payload: PlaybackPositionPayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<PlaybackPositionPayload>('playback:position', (event) => handler(event.payload));
}

export async function onPlaybackQueueChanged(
  handler: (payload: PlaybackQueuePayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<PlaybackQueuePayload>('playback:queue-changed', (event) => handler(event.payload));
}

export async function onPlaybackError(
  handler: (payload: PlaybackErrorPayload) => void,
): Promise<UnlistenFn> {
  if (!isTauriRuntime()) return () => {};
  return listen<PlaybackErrorPayload>('playback:error', (event) => handler(event.payload));
}

// --- Phase 4: Playlists, Favourites & History IPC commands ---

export function listPlaylists(): Promise<PlaylistSummary[]> {
  return callCommand<PlaylistSummary[]>('list_playlists');
}

export function getPlaylistTracks(playlistId: number): Promise<PlaylistTrackItem[]> {
  return callCommand<PlaylistTrackItem[], { playlistId: number }>('get_playlist_tracks', {
    playlistId,
  });
}

export function createPlaylist(name: string, description?: string): Promise<PlaylistSummary> {
  return callCommand<PlaylistSummary, { name: string; description?: string }>('create_playlist', {
    name,
    description,
  });
}

export function renamePlaylist(
  playlistId: number,
  name: string,
  description?: string,
): Promise<PlaylistSummary> {
  return callCommand<
    PlaylistSummary,
    { playlistId: number; name: string; description?: string }
  >('rename_playlist', { playlistId, name, description });
}

export function deletePlaylist(playlistId: number): Promise<void> {
  return callCommand<void, { playlistId: number }>('delete_playlist', { playlistId });
}

export function addTracksToPlaylist(playlistId: number, trackIds: number[]): Promise<number> {
  return callCommand<number, { playlistId: number; trackIds: number[] }>('add_tracks_to_playlist', {
    playlistId,
    trackIds,
  });
}

export function removePlaylistItem(playlistId: number, position: number): Promise<void> {
  return callCommand<void, { playlistId: number; position: number }>('remove_playlist_item', {
    playlistId,
    position,
  });
}

export function reorderPlaylistItem(
  playlistId: number,
  fromIndex: number,
  toIndex: number,
): Promise<void> {
  return callCommand<void, { playlistId: number; fromIndex: number; toIndex: number }>(
    'reorder_playlist_item',
    { playlistId, fromIndex, toIndex },
  );
}

export function toggleFavouriteTrack(trackId: number): Promise<boolean> {
  return callCommand<boolean, { trackId: number }>('toggle_favourite_track', { trackId });
}

export function getFavouriteTrackIds(): Promise<number[]> {
  return callCommand<number[]>('get_favourite_track_ids');
}

export function getFavouriteTracks(): Promise<Track[]> {
  return callCommand<Track[]>('get_favourite_tracks');
}

export function getRecentlyPlayed(limit?: number): Promise<Track[]> {
  return callCommand<Track[], { limit?: number }>('get_recently_played', { limit });
}

export function getMostPlayed(limit?: number): Promise<MostPlayedTrack[]> {
  return callCommand<MostPlayedTrack[], { limit?: number }>('get_most_played', { limit });
}

export function clearPlayHistory(): Promise<number> {
  return callCommand<number>('clear_play_history');
}

export function getHomeRecommendations(limit?: number): Promise<Track[]> {
  return callCommand<Track[], { limit?: number }>('get_home_recommendations', { limit });
}

// --- Phase 5: Optional Real-Time Visualizer IPC ---

export async function startVisualizer(
  onFrame: (frame: VisualizerFrame) => void,
): Promise<void> {
  if (!isTauriRuntime()) return;
  const channel = new Channel<VisualizerFrame>();
  channel.onmessage = onFrame;
  await invoke('start_visualizer', { onFrame: channel });
}

export async function stopVisualizer(): Promise<void> {
  if (!isTauriRuntime()) return;
  await invoke('stop_visualizer');
}
