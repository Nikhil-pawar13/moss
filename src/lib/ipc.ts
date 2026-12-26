import { invoke } from '@tauri-apps/api/core';
import type {
  AppErrorCode,
  AppErrorPayload,
  AppInfo,
  LibraryRoot,
  SettingEntry,
  SettingsMap,
} from '@/types/music';

const VALID_ERROR_CODES: ReadonlySet<string> = new Set<AppErrorCode>([
  'IO_ERROR',
  'DB_ERROR',
  'PATH_ERROR',
  'VALIDATION_ERROR',
  'NOT_IMPLEMENTED',
  'STATE_ERROR',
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
