import { RADIO_DSP_MODES, type RadioDspMode, type Track } from '@/data/tracks';
import type { RepeatMode } from '@/context/PlayerContext';
import type { EqSettings } from '@/hooks/useAudioEngine';
import type { AmbientLevels } from '@/hooks/useAmbientAudio';
import {
  ensureAnonSession,
  getSupabase,
  getSupabasePublicUrlBase,
  isSupabaseConfigured,
} from '@/lib/supabase';
import { MAX_SESSION_BYTES, MAX_SESSION_TRACKS, MAX_TRACK_BYTES } from '@/lib/roomStorage';

const ROOM_CODE_PATTERN = /^QZ-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const ALLOWED_EXTS = new Set(['mp3', 'flac', 'ogg', 'opus', 'wav', 'm4a']);
const VALID_DSP_MODES = new Set<RadioDspMode>(RADIO_DSP_MODES.map((m) => m.id));
const RECENT_ROOMS_KEY = 'moss_recent_rooms';
const MAX_RECENT_ROOMS = 5;

export interface SavedSessionQueueItem {
  trackId: string;
  builtinId?: string;
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  sizeBytes?: number;
  storagePath?: string;
  remoteUrl?: string;
  uploadedBy: string;
  addedAt: number;
}

export interface SavedSessionPayload {
  queue: SavedSessionQueueItem[];
  env: {
    dspMode: RadioDspMode;
    eq: EqSettings;
    ambientMix: {
      levels: AmbientLevels;
      isMuted: boolean;
    };
    emergencyLampOn: boolean;
    signalShield: boolean;
  };
  playback: {
    currentTrackId: string;
    positionSec: number;
    shuffle: boolean;
    repeatMode: RepeatMode;
    speed: number;
  };
}

export interface RoomSessionRecord {
  roomCode: string;
  name: string;
  payload: SavedSessionPayload;
  rev: number;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export type SessionErrorCode =
  | 'OFFLINE'
  | 'INVALID'
  | 'REV_CONFLICT'
  | 'TOO_FAST'
  | 'OVER_LIMIT'
  | 'ERROR';

export type GetSessionResult =
  | { ok: true; session: RoomSessionRecord | null }
  | { ok: false; errorCode: SessionErrorCode; message: string };

export type SaveSessionResult =
  | { ok: true; rev: number }
  | { ok: false; errorCode: SessionErrorCode; message: string };

export type DeleteSessionResult =
  | { ok: true }
  | { ok: false; errorCode: SessionErrorCode; message: string };

export interface RecentRoomEntry {
  code: string;
  name: string;
  lastSeen: number;
}

export function sanitizeSessionName(raw: unknown, roomCode: string): string {
  const cleaned =
    typeof raw === 'string'
      ? raw.replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 24)
      : '';
  return cleaned || `SESSION ${roomCode}`;
}

function sanitizeStr(val: unknown, maxLen: number): string {
  return typeof val === 'string' ? val.trim().slice(0, maxLen) : '';
}

function clampNum(val: unknown, min: number, max: number, fallback: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.max(min, Math.min(max, val));
}

function isValidRemoteUrlForRoom(rawUrl: unknown, roomCode: string): rawUrl is string {
  if (typeof rawUrl !== 'string') return false;
  const trimmed = rawUrl.trim();
  const base = getSupabasePublicUrlBase();
  if (!base) return false;
  const prefix = `${base}/storage/v1/object/public/room-tapes/${roomCode}/`;
  if (!trimmed.startsWith(prefix)) return false;
  const rest = trimmed.slice(prefix.length).split('?')[0];
  if (!rest || rest.includes('/') || rest.includes('..')) return false;
  const parts = rest.split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
  return ALLOWED_EXTS.has(ext) && /^[0-9a-f-]{36}\.[a-z0-9]+$/i.test(rest);
}

export function parseSavedSessionRecord(raw: unknown): RoomSessionRecord | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const roomCode = sanitizeStr(obj.roomCode, 16).toUpperCase();
  if (!ROOM_CODE_PATTERN.test(roomCode)) return null;

  const rev = Math.max(1, Math.round(clampNum(obj.rev, 1, 1_000_000, 1)));
  const name = sanitizeSessionName(obj.name, roomCode);
  const rawPayload =
    obj.payload && typeof obj.payload === 'object'
      ? (obj.payload as Record<string, unknown>)
      : null;
  if (!rawPayload) return null;

  const rawQueue = Array.isArray(rawPayload.queue) ? rawPayload.queue : [];
  const queue: SavedSessionQueueItem[] = [];

  for (const entry of rawQueue) {
    if (queue.length >= MAX_SESSION_TRACKS) break;
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const trackId = sanitizeStr(item.trackId, 64);
    if (!trackId) continue;

    const builtinId = sanitizeStr(item.builtinId, 64) || undefined;
    const remoteUrl = isValidRemoteUrlForRoom(item.remoteUrl, roomCode) ? item.remoteUrl : undefined;
    if (!builtinId && !remoteUrl) continue;

    const storagePathRaw = sanitizeStr(item.storagePath, 80);
    const storagePath =
      storagePathRaw && storagePathRaw.startsWith(`${roomCode}/`) && !storagePathRaw.includes('..')
        ? storagePathRaw
        : undefined;

    queue.push({
      trackId,
      builtinId,
      title: sanitizeStr(item.title, 64) || 'Saved Tape',
      artist: sanitizeStr(item.artist, 64) || 'RUNNER',
      album: sanitizeStr(item.album, 64) || undefined,
      durationSec: clampNum(item.durationSec, 0, 86400, 0),
      sizeBytes:
        typeof item.sizeBytes === 'number'
          ? clampNum(item.sizeBytes, 0, MAX_TRACK_BYTES, 0)
          : undefined,
      storagePath,
      remoteUrl,
      uploadedBy: sanitizeStr(item.uploadedBy, 16) || 'RUNNER',
      addedAt: clampNum(item.addedAt, 0, Number.MAX_SAFE_INTEGER, Date.now()),
    });
  }

  const rawEnv =
    rawPayload.env && typeof rawPayload.env === 'object'
      ? (rawPayload.env as Record<string, unknown>)
      : {};
  const dspMode = VALID_DSP_MODES.has(rawEnv.dspMode as RadioDspMode)
    ? (rawEnv.dspMode as RadioDspMode)
    : 'direct';
  const rawEq =
    rawEnv.eq && typeof rawEnv.eq === 'object'
      ? (rawEnv.eq as Record<string, unknown>)
      : {};
  const rawAmb =
    rawEnv.ambientMix && typeof rawEnv.ambientMix === 'object'
      ? (rawEnv.ambientMix as Record<string, unknown>)
      : {};
  const rawLevels =
    rawAmb.levels && typeof rawAmb.levels === 'object'
      ? (rawAmb.levels as Record<string, unknown>)
      : {};

  const rawPlayback =
    rawPayload.playback && typeof rawPayload.playback === 'object'
      ? (rawPayload.playback as Record<string, unknown>)
      : {};
  const repeatRaw = rawPlayback.repeatMode;
  const repeatMode: RepeatMode =
    repeatRaw === 'off' || repeatRaw === 'all' || repeatRaw === 'one' ? repeatRaw : 'all';

  return {
    roomCode,
    name,
    rev,
    createdAt: sanitizeStr(obj.createdAt, 64) || new Date().toISOString(),
    updatedAt: sanitizeStr(obj.updatedAt, 64) || new Date().toISOString(),
    expiresAt:
      sanitizeStr(obj.expiresAt, 64) || new Date(Date.now() + 7 * 86400_000).toISOString(),
    payload: {
      queue,
      env: {
        dspMode,
        eq: {
          low: clampNum(rawEq.low, -12, 12, 0),
          mid: clampNum(rawEq.mid, -12, 12, 0),
          high: clampNum(rawEq.high, -12, 12, 0),
        },
        ambientMix: {
          levels: {
            rain: clampNum(rawLevels.rain, 0, 1, 0),
            wind: clampNum(rawLevels.wind, 0, 1, 0),
            hiss: clampNum(rawLevels.hiss, 0, 1, 0),
            rumble: clampNum(rawLevels.rumble, 0, 1, 0),
          },
          isMuted: Boolean(rawAmb.isMuted),
        },
        emergencyLampOn:
          rawEnv.emergencyLampOn !== undefined ? Boolean(rawEnv.emergencyLampOn) : true,
        signalShield: Boolean(rawEnv.signalShield),
      },
      playback: {
        currentTrackId: sanitizeStr(rawPlayback.currentTrackId, 64),
        positionSec: clampNum(rawPlayback.positionSec, 0, 86400, 0),
        shuffle: Boolean(rawPlayback.shuffle),
        repeatMode,
        speed: clampNum(rawPlayback.speed, 0.5, 2, 1),
      },
    },
  };
}

function mapRpcError(err: { message?: string } | null | undefined): {
  errorCode: SessionErrorCode;
  message: string;
} {
  const msg = (err?.message || '').toUpperCase();
  if (msg.includes('REV_CONFLICT')) {
    return { errorCode: 'REV_CONFLICT', message: 'SESSION REVISION CONFLICT' };
  }
  if (msg.includes('TOO_FAST')) {
    return { errorCode: 'TOO_FAST', message: 'SAVED TOO FAST // THROTTLED' };
  }
  if (
    msg.includes('PAYLOAD_TOO_LARGE') ||
    msg.includes('QUEUE_TOO_LONG') ||
    msg.includes('STORAGE_LIMIT_EXCEEDED')
  ) {
    return { errorCode: 'OVER_LIMIT', message: 'ROOM TAPE FULL' };
  }
  return { errorCode: 'ERROR', message: err?.message || 'SESSION RPC FAILED' };
}

export async function getSession(code: string): Promise<GetSessionResult> {
  if (!isSupabaseConfigured) {
    return { ok: false, errorCode: 'OFFLINE', message: 'ROOMS OFFLINE' };
  }
  const normalized = code.trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(normalized)) {
    return { ok: false, errorCode: 'INVALID', message: 'INVALID ROOM CODE' };
  }

  try {
    const sb = await getSupabase();
    if (!sb) return { ok: false, errorCode: 'OFFLINE', message: 'ROOMS OFFLINE' };
    await ensureAnonSession();

    const { data, error } = await sb.rpc('get_room_session', { p_code: normalized });
    if (error) {
      return { ok: false, ...mapRpcError(error) };
    }
    return { ok: true, session: parseSavedSessionRecord(data) };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'ERROR',
      message: err instanceof Error ? err.message : 'FAILED TO LOAD SESSION',
    };
  }
}

export async function saveSession(
  code: string,
  name: string,
  payload: SavedSessionPayload,
  expectedRev: number
): Promise<SaveSessionResult> {
  if (!isSupabaseConfigured) {
    return { ok: false, errorCode: 'OFFLINE', message: 'ROOMS OFFLINE' };
  }
  const normalized = code.trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(normalized)) {
    return { ok: false, errorCode: 'INVALID', message: 'INVALID ROOM CODE' };
  }
  if (payload.queue.length > MAX_SESSION_TRACKS) {
    return { ok: false, errorCode: 'OVER_LIMIT', message: 'ROOM TAPE FULL' };
  }
  const totalBytes = payload.queue.reduce((acc, item) => acc + (item.sizeBytes || 0), 0);
  if (totalBytes > MAX_SESSION_BYTES) {
    return { ok: false, errorCode: 'OVER_LIMIT', message: 'ROOM TAPE FULL' };
  }

  try {
    const sb = await getSupabase();
    if (!sb) return { ok: false, errorCode: 'OFFLINE', message: 'ROOMS OFFLINE' };
    await ensureAnonSession();

    const cleanName = sanitizeSessionName(name, normalized);
    const { data, error } = await sb.rpc('save_room_session', {
      p_code: normalized,
      p_name: cleanName,
      p_payload: payload,
      p_expected_rev: Math.max(0, Math.round(expectedRev)),
    });
    if (error) {
      return { ok: false, ...mapRpcError(error) };
    }
    const nextRev = typeof data === 'number' && Number.isFinite(data) ? data : expectedRev + 1;
    return { ok: true, rev: nextRev };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'ERROR',
      message: err instanceof Error ? err.message : 'FAILED TO SAVE SESSION',
    };
  }
}

export async function deleteSession(code: string): Promise<DeleteSessionResult> {
  if (!isSupabaseConfigured) {
    return { ok: false, errorCode: 'OFFLINE', message: 'ROOMS OFFLINE' };
  }
  const normalized = code.trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(normalized)) {
    return { ok: false, errorCode: 'INVALID', message: 'INVALID ROOM CODE' };
  }

  try {
    const sb = await getSupabase();
    if (!sb) return { ok: false, errorCode: 'OFFLINE', message: 'ROOMS OFFLINE' };
    await ensureAnonSession();

    const { error } = await sb.rpc('delete_room_session', { p_code: normalized });
    if (error) {
      return { ok: false, ...mapRpcError(error) };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      errorCode: 'ERROR',
      message: err instanceof Error ? err.message : 'FAILED TO DELETE SESSION',
    };
  }
}

/**
 * Only shared room tracks and built-in tapes are serialized into saved sessions.
 * Local-only IndexedDB / blob files are never persisted.
 */
export function buildSavedQueueFromTracks(tracks: Track[]): SavedSessionQueueItem[] {
  const out: SavedSessionQueueItem[] = [];
  for (const t of tracks) {
    if (out.length >= MAX_SESSION_TRACKS) break;
    if (t.isRoomTrack && t.remoteUrl) {
      out.push({
        trackId: t.id,
        title: t.title.slice(0, 64),
        artist: t.artist.slice(0, 64),
        album: t.album ? t.album.slice(0, 64) : undefined,
        durationSec: Number.isFinite(t.durationSec) ? Math.max(0, t.durationSec) : 0,
        sizeBytes: Number.isFinite(t.fileSize) ? Math.max(0, Math.round(t.fileSize)) : 0,
        storagePath: t.storagePath,
        remoteUrl: t.remoteUrl,
        uploadedBy: (t.uploadedBy || 'RUNNER').slice(0, 16),
        addedAt: Number.isFinite(t.addedAt) ? t.addedAt : Date.now(),
      });
    } else if (t.isBuiltIn) {
      out.push({
        trackId: t.id,
        builtinId: t.id,
        title: t.title.slice(0, 64),
        artist: t.artist.slice(0, 64),
        album: t.album ? t.album.slice(0, 64) : undefined,
        durationSec: Number.isFinite(t.durationSec) ? Math.max(0, t.durationSec) : 0,
        uploadedBy: 'QZ-07',
        addedAt: Number.isFinite(t.addedAt) ? t.addedAt : 0,
      });
    }
  }
  return out;
}

/**
 * Parallel HEAD verification (5s timeout per URL) when resuming a saved session.
 */
export async function verifyRemoteQueueUrls(
  items: SavedSessionQueueItem[]
): Promise<{ valid: SavedSessionQueueItem[]; expiredCount: number }> {
  let expiredCount = 0;

  const checks = await Promise.all(
    items.map(async (item): Promise<SavedSessionQueueItem | null> => {
      if (!item.remoteUrl) {
        return item.builtinId ? item : null;
      }
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 5000);
      try {
        const res = await fetch(item.remoteUrl, {
          method: 'HEAD',
          signal: controller.signal,
        });
        clearTimeout(timer);
        if (res.ok) return item;
        expiredCount += 1;
        return null;
      } catch {
        clearTimeout(timer);
        expiredCount += 1;
        return null;
      }
    })
  );

  return {
    valid: checks.filter((c): c is SavedSessionQueueItem => Boolean(c)),
    expiredCount,
  };
}

export function getRecentRooms(): RecentRoomEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(RECENT_ROOMS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const valid: RecentRoomEntry[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const code = sanitizeStr(obj.code, 16).toUpperCase();
      if (!ROOM_CODE_PATTERN.test(code)) continue;
      valid.push({
        code,
        name: sanitizeSessionName(obj.name, code),
        lastSeen: clampNum(obj.lastSeen, 0, Number.MAX_SAFE_INTEGER, Date.now()),
      });
    }
    valid.sort((a, b) => b.lastSeen - a.lastSeen);
    return valid.slice(0, MAX_RECENT_ROOMS);
  } catch {
    return [];
  }
}

export function upsertRecentRoom(code: string, name?: string): RecentRoomEntry[] {
  if (typeof window === 'undefined') return [];
  const normalized = code.trim().toUpperCase();
  if (!ROOM_CODE_PATTERN.test(normalized)) return getRecentRooms();

  const existing = getRecentRooms().filter((r) => r.code !== normalized);
  const next: RecentRoomEntry[] = [
    {
      code: normalized,
      name: sanitizeSessionName(name, normalized),
      lastSeen: Date.now(),
    },
    ...existing,
  ].slice(0, MAX_RECENT_ROOMS);

  try {
    localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function removeRecentRoom(code: string): RecentRoomEntry[] {
  if (typeof window === 'undefined') return [];
  const normalized = code.trim().toUpperCase();
  const next = getRecentRooms().filter((r) => r.code !== normalized);
  try {
    localStorage.setItem(RECENT_ROOMS_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

export function computeDaysUntilExpiry(expiresAtIso: string | null): number {
  if (!expiresAtIso) return 7;
  const ts = Date.parse(expiresAtIso);
  if (!Number.isFinite(ts)) return 7;
  const diffDays = Math.ceil((ts - Date.now()) / 86_400_000);
  return Math.max(1, diffDays);
}

export function formatRelativeAgo(isoOrEpoch: string | number): string {
  const ts = typeof isoOrEpoch === 'number' ? isoOrEpoch : Date.parse(isoOrEpoch);
  if (!Number.isFinite(ts)) return 'JUST NOW';
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'JUST NOW';
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}M AGO`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}H AGO`;
  const days = Math.floor(hrs / 24);
  return `${days}D AGO`;
}
