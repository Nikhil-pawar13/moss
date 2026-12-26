import { convertFileSrc, invoke } from '@tauri-apps/api/core';
import { listen, type UnlistenFn } from '@tauri-apps/api/event';
import type {
  AlbumSummary,
  AppErrorCode,
  AppErrorPayload,
  AppInfo,
  ArtistSummary,
  LibraryRoot,
  LibraryStats,
  ScanProgress,
  ScanSummary,
  SettingEntry,
  SettingsMap,
  Track,
  TrackQuery,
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
