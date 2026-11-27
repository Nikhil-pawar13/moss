'use client';

import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import {
  RADIO_DSP_MODES,
  detectFormatBadge,
  formatDuration,
  type RadioDspMode,
  type Track,
} from '@/data/tracks';
import type { EqSettings } from '@/hooks/useAudioEngine';
import type { AmbientLevels } from '@/hooks/useAmbientAudio';
import type { ThreatLevel } from '@/hooks/useThreatEngine';
import {
  usePlayer,
  type RepeatMode,
  type RoomPlayerAction,
} from '@/context/PlayerContext';
import {
  useEnvironment,
  type RoomEnvAction,
  type RoomEnvControlKey,
} from '@/context/EnvironmentContext';
import {
  ROOMS_OFFLINE_LABEL,
  getSupabase,
  getSupabasePublicUrlBase,
  isSupabaseConfigured,
} from '@/lib/supabase';
import { parseAudioMetadata } from '@/lib/audioMetadata';
import {
  MAX_SESSION_BYTES,
  MAX_SESSION_TRACKS,
  ROOM_COPYRIGHT_NOTICE,
  deleteMyRoomTracks,
  deleteRoomTrack,
  uploadRoomTrack,
} from '@/lib/roomStorage';
import {
  type RecentRoomEntry,
  type RoomSessionRecord,
  type SavedSessionPayload,
  buildSavedQueueFromTracks,
  deleteSession,
  getRecentRooms,
  getSession,
  removeRecentRoom,
  sanitizeSessionName,
  saveSession,
  upsertRecentRoom,
  verifyRemoteQueueUrls,
} from '@/lib/roomSessions';
import {
  getRoomClockState,
  roomNow,
  startRoomClockSync,
  syncRoomClock,
} from '@/lib/roomClock';
import {
  type SyncState,
  VALID_SYNC_STATES,
  deriveSyncStatus,
  resetSyncStatusStore,
  updateSyncStatusStore,
} from '@/lib/syncStatus';

export const MAX_PEERS = 6;
const ROOM_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const ROOM_CODE_REGEX = /^QZ-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;
const STORAGE_CALLSIGN_KEY = 'moss_callsign';
const STORAGE_LISTENER_ID_KEY = 'moss_listener_id';
const ALLOWED_ROOM_EXTS = new Set(['mp3', 'flac', 'ogg', 'opus', 'wav', 'm4a']);
const VALID_MODES = new Set<RadioDspMode>(RADIO_DSP_MODES.map((m) => m.id));
const PEER_COLORS = ['#b4d49c', '#e89c46', '#7cc4d6', '#d6d2c4', '#c97b2b', '#8fae79'];

const MAX_INCOMING_MSGS_PER_SEC = 40;
const ENV_THROTTLE_MS = 100;
const DRAG_IGNORE_AFTER_RELEASE_MS = 500;
const DRIFT_CHECK_INTERVAL_MS = 2000;
const REQUEST_STATE_INTERVAL_MS = 1500;
const REQUEST_STATE_MAX_RETRIES = 5;

export interface RoomPeer {
  peerId: string;
  callsign: string;
  joinedAt: number;
  color: string;
}

export interface RemotePeerCursor {
  peerId: string;
  callsign: string;
  color: string;
  x: number;
  y: number;
  flashlightOn: boolean;
  updatedAt: number;
}

export interface SerializedRoomTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  durationSec: number;
  mimeType: string;
  fileSize: number;
  addedAt: number;
  remoteUrl: string;
  storagePath?: string;
  uploadedBy: string;
}

export interface PlaybackAnchor {
  trackId: string;
  isPlaying: boolean;
  anchorPositionSec: number;
  anchorEpochMs: number;
  speed: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
}

interface EnvPatchPayload {
  dspMode?: RadioDspMode;
  hallSlowdown?: boolean;
  eqLow?: number;
  eqMid?: number;
  eqHigh?: number;
  rain?: number;
  wind?: number;
  hiss?: number;
  rumble?: number;
  ambientMuted?: boolean;
  emergencyLampOn?: boolean;
  signalShield?: boolean;
}

type DomainName = 'playback' | 'queue' | 'env' | 'threat' | 'lock';

interface Watermark {
  v: number;
  from: string;
}

type IncomingEventName =
  | 'request_state'
  | 'sync_snapshot'
  | 'playback_update'
  | 'queue_update'
  | 'env_update'
  | 'cursor_update'
  | 'threat_event'
  | 'activity_ping'
  | 'host_lock'
  | 'session_meta'
  | 'sync_report';

const KNOWN_EVENTS = new Set<IncomingEventName>([
  'request_state',
  'sync_snapshot',
  'playback_update',
  'queue_update',
  'env_update',
  'cursor_update',
  'threat_event',
  'activity_ping',
  'host_lock',
  'session_meta',
  'sync_report',
]);

export interface PeerSyncReport {
  state: SyncState;
  driftMs: number;
  updatedAt: number;
}

export interface RoomActivityEntry {
  id: string;
  text: string;
  at: number;
}

export interface RoomToastItem {
  id: string;
  text: string;
}

interface RoomContextValue {
  isConfigured: boolean;
  offlineLabel: string;
  inRoom: boolean;
  roomCode: string | null;
  status: 'idle' | 'joining' | 'connected' | 'error';
  errorMessage: string | null;
  peerId: string;
  callsign: string;
  setCallsign: (next: string) => void;
  peers: RoomPeer[];
  hostPeerId: string | null;
  isHost: boolean;
  hostLocked: boolean;
  isGuestLocked: boolean;
  toggleHostLock: () => void;
  sessionName: string;
  setSessionName: (next: string) => void;
  sessionRev: number;
  sessionExpiresAt: string | null;
  pendingResumeSession: RoomSessionRecord | null;
  isResolvingResume: boolean;
  recentRooms: RecentRoomEntry[];
  removeRecentRoomEntry: (code: string) => void;
  resumeSavedSession: () => Promise<void>;
  startFreshSession: () => Promise<void>;
  forgetSavedSession: () => Promise<void>;
  roomToast: string | null;
  roomToasts: RoomToastItem[];
  activityLog: RoomActivityEntry[];
  tapToSyncPending: boolean;
  isUploadingRoomTrack: boolean;
  uploadProgressPct: number;
  uploadStatusText: string | null;
  remotePeersRef: React.RefObject<Map<string, RemotePeerCursor>>;
  createRoom: () => Promise<string | null>;
  joinRoom: (code: string) => Promise<boolean>;
  leaveRoom: () => Promise<void>;
  clearRoomError: () => void;
  uploadRoomAudioFiles: (files: FileList | File[]) => Promise<{ added: number; errors: number }>;
  markControlDragging: (control: RoomEnvControlKey | 'eqLow' | 'eqMid' | 'eqHigh' | 'dspMode' | 'hallSlowdown' | 'signalShield', active: boolean) => void;
  broadcastThreatEvent: (level: ThreatLevel) => void;
  registerThreatHandlers: (handlers: {
    applyRemoteThreat: (level: ThreatLevel) => void;
  } | null) => void;
  emitActivityPing: (text: string) => void;
  peerSyncReports: Record<string, PeerSyncReport>;
  resyncNow: () => Promise<void>;
}

const RoomContext = createContext<RoomContextValue | null>(null);

function probeAudioDuration(file: File): Promise<number> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const probe = document.createElement('audio');
    const done = (sec: number) => {
      probe.removeAttribute('src');
      probe.load();
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(sec) && sec > 0 ? sec : 0);
    };
    const timer = window.setTimeout(() => done(0), 3000);
    probe.preload = 'metadata';
    probe.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(probe.duration);
    };
    probe.onerror = () => {
      window.clearTimeout(timer);
      done(0);
    };
    probe.src = url;
  });
}

function sanitizeString(val: unknown, maxLen = 64): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

export function sanitizeCallsign(raw: unknown): string {
  const cleaned = typeof raw === 'string' ? raw.replace(/[^A-Za-z0-9 _-]/g, '').trim().slice(0, 16) : '';
  return cleaned || 'RUNNER-01';
}

export function normalizeRoomCode(raw: string): string | null {
  const clean = raw.trim().toUpperCase();
  return ROOM_CODE_REGEX.test(clean) ? clean : null;
}

export function generateRoomCode(): string {
  const buf = new Uint8Array(16);
  let suffix = '';
  const maxValid = Math.floor(256 / ROOM_ALPHABET.length) * ROOM_ALPHABET.length; // 248
  while (suffix.length < 6) {
    crypto.getRandomValues(buf);
    for (let i = 0; i < buf.length && suffix.length < 6; i++) {
      if (buf[i] < maxValid) {
        suffix += ROOM_ALPHABET[buf[i] % ROOM_ALPHABET.length];
      }
    }
  }
  return `QZ-${suffix}`;
}

function clamp(n: unknown, min: number, max: number, fallback: number): number {
  if (typeof n !== 'number' || !Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, n));
}

function colorForPeer(peerId: string): string {
  let hash = 0;
  for (let i = 0; i < peerId.length; i++) {
    hash = (hash * 31 + peerId.charCodeAt(i)) | 0;
  }
  return PEER_COLORS[Math.abs(hash) % PEER_COLORS.length];
}

function isValidRoomAudioUrl(url: unknown, roomCode: string): url is string {
  if (typeof url !== 'string' || !roomCode) return false;
  const trimmed = url.trim();
  const base = getSupabasePublicUrlBase();
  if (!base) return false;
  const expectedPrefix = `${base}/storage/v1/object/public/room-tapes/${roomCode}/`;
  if (!trimmed.startsWith(expectedPrefix)) return false;

  const rest = trimmed.slice(expectedPrefix.length).split('?')[0];
  if (!rest || rest.includes('/') || rest.includes('..')) return false;
  const parts = rest.split('.');
  const ext = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
  return ALLOWED_ROOM_EXTS.has(ext) && /^[0-9a-f-]{36}\.[a-z0-9]+$/i.test(rest);
}

function serializeTrack(track: Track): SerializedRoomTrack | null {
  if (!track.remoteUrl) return null;
  return {
    id: track.id,
    title: track.title.slice(0, 64),
    artist: track.artist.slice(0, 64),
    album: track.album ? track.album.slice(0, 64) : undefined,
    durationSec: Number.isFinite(track.durationSec) ? Math.max(0, track.durationSec) : 0,
    mimeType: (track.mimeType || 'audio/mpeg').slice(0, 64),
    fileSize: Math.max(0, Math.round(track.fileSize || 0)),
    addedAt: Number.isFinite(track.addedAt) ? track.addedAt : Date.now(),
    remoteUrl: track.remoteUrl,
    storagePath: track.storagePath,
    uploadedBy: (track.uploadedBy || 'RUNNER').slice(0, 16),
  };
}

function deserializeRoomTrack(raw: unknown, roomCode: string): Track | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = sanitizeString(obj.id, 64);
  if (!id || !isValidRoomAudioUrl(obj.remoteUrl, roomCode)) return null;

  const storagePath = sanitizeString(obj.storagePath, 64);
  if (
    storagePath &&
    (!storagePath.startsWith(`${roomCode}/`) || storagePath.includes('..'))
  ) {
    return null;
  }

  const title = sanitizeString(obj.title, 64) || 'Remote Tape';
  const artist = sanitizeString(obj.artist, 64) || 'Unknown Runner';
  const album = sanitizeString(obj.album, 64) || undefined;
  const durationSec = clamp(obj.durationSec, 0, 86400, 0);
  const mimeType = sanitizeString(obj.mimeType, 64) || 'audio/mpeg';
  const fileSize = clamp(obj.fileSize, 0, 48_000_000, 0);
  const addedAt = clamp(obj.addedAt, 0, Number.MAX_SAFE_INTEGER, 0);
  const uploadedBy = sanitizeCallsign(obj.uploadedBy);

  return {
    id,
    title,
    artist,
    album,
    durationSec,
    duration: durationSec > 0 ? formatDuration(durationSec) : '--:--',
    mimeType,
    fileSize,
    addedAt,
    isBuiltIn: false,
    sourceKind: 'room',
    formatBadge: detectFormatBadge(`${mimeType} ${obj.remoteUrl}`, false),
    remoteUrl: obj.remoteUrl,
    storagePath: storagePath || undefined,
    uploadedBy,
    isRoomTrack: true,
  };
}

function updateUrlRoomParam(code: string | null) {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  if (code) {
    url.searchParams.set('room', code);
  } else {
    url.searchParams.delete('room');
  }
  window.history.replaceState(null, '', url.toString());
}

function electHost(peers: RoomPeer[]): string | null {
  if (peers.length === 0) return null;
  const sorted = [...peers].sort((a, b) => {
    if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
    return a.peerId < b.peerId ? -1 : a.peerId > b.peerId ? 1 : 0;
  });
  return sorted[0]?.peerId ?? null;
}

export function RoomProvider({ children }: { children: React.ReactNode }) {
  const player = usePlayer();
  const env = useEnvironment();

  const [peerId, setPeerId] = useState('');
  const [callsign, setCallsignState] = useState('RUNNER-01');
  const [roomCode, setRoomCode] = useState<string | null>(null);
  const [status, setStatus] = useState<'idle' | 'joining' | 'connected' | 'error'>('idle');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [peers, setPeers] = useState<RoomPeer[]>([]);
  const [hostLocked, setHostLocked] = useState(false);
  const [roomToast, setRoomToast] = useState<string | null>(null);
  const [roomToasts, setRoomToasts] = useState<RoomToastItem[]>([]);
  const [activityLog, setActivityLog] = useState<RoomActivityEntry[]>([]);
  const [tapToSyncPending, setTapToSyncPending] = useState(false);
  const [isUploadingRoomTrack, setIsUploadingRoomTrack] = useState(false);
  const [uploadProgressPct, setUploadProgressPct] = useState(0);
  const [uploadStatusText, setUploadStatusText] = useState<string | null>(null);
  const [sessionName, setSessionNameState] = useState('SESSION');
  const [sessionRev, setSessionRev] = useState(0);
  const [sessionExpiresAt, setSessionExpiresAt] = useState<string | null>(null);
  const [pendingResumeSession, setPendingResumeSession] = useState<RoomSessionRecord | null>(null);
  const [isResolvingResume, setIsResolvingResume] = useState(false);
  const [recentRooms, setRecentRooms] = useState<RecentRoomEntry[]>([]);
  const [peerSyncReports, setPeerSyncReports] = useState<Record<string, PeerSyncReport>>({});

  const sessionRevRef = useRef(0);
  const sessionExpiresAtRef = useRef<string | null>(null);
  const pendingResumeRef = useRef<RoomSessionRecord | null>(null);
  const subscribedRef = useRef(false);
  const hasSubscribedOnceRef = useRef(false);
  const initialPresenceCheckedRef = useRef(false);
  const channelStateRef = useRef<string>('IDLE');
  const lastSnapshotAtRef = useRef(0);
  const driftSamplesRef = useRef<number[]>([]);
  const lastDriftMedianRef = useRef(0);
  const tapToSyncRef = useRef(false);
  const statusRef = useRef<'idle' | 'joining' | 'connected' | 'error'>('idle');
  const lastSignalLostToastAtRef = useRef(0);
  const lastSignalRestoredToastAtRef = useRef(0);
  const syncReportStateRef = useRef<{ lastState: SyncState; lastSentAt: number }>({
    lastState: 'SOLO',
    lastSentAt: 0,
  });
  const sessionSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionSaveDirtyRef = useRef(false);
  const inFlightSaveRef = useRef(false);

  const remotePeersRef = useRef<Map<string, RemotePeerCursor>>(new Map());
  const channelRef = useRef<RealtimeChannel | null>(null);
  const clockStopRef = useRef<(() => void) | null>(null);

  // Lamport logical clock & domain watermarks (v, from)
  const lamportRef = useRef(0);
  const watermarksRef = useRef<Record<DomainName, Watermark>>({
    playback: { v: 0, from: '' },
    queue: { v: 0, from: '' },
    env: { v: 0, from: '' },
    threat: { v: 0, from: '' },
    lock: { v: 0, from: '' },
  });

  // Self-asserted peer identity rate limiting: per-peer incoming rate cap (40 msgs/sec)
  const peerRateRef = useRef<Map<string, { windowStartMs: number; count: number }>>(new Map());
  const pingRateRef = useRef<Map<string, number>>(new Map());
  const dragGuardsRef = useRef<Map<string, { active: boolean; releasedAtMs: number }>>(new Map());
  const threatHandlersRef = useRef<{ applyRemoteThreat: (level: ThreatLevel) => void } | null>(null);
  const threatTimersRef = useRef<ReturnType<typeof setTimeout>[]>([]);

  const playbackAnchorRef = useRef<PlaybackAnchor | null>(null);
  const snapshotReceivedRef = useRef(false);
  const fallbackSnapshotTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const reqStateTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const queueToastTimersRef = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const remoteActionToastGateRef = useRef<Map<string, number>>(new Map());
  const gestureRetryCleanupRef = useRef<(() => void) | null>(null);

  // Env throttle state (100ms leading + trailing coalesce)
  const pendingEnvPatchRef = useRef<EnvPatchPayload>({});
  const envLastSentMsRef = useRef(0);
  const envTrailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Cursor throttle state
  const cursorStateRef = useRef({ lastX: -1, lastY: -1, lastSentAt: 0, wasFlashOn: false });
  const cursorTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCursorPosRef = useRef<{ x: number; y: number } | null>(null);

  // Live mirrors read by async callbacks / timers without stale closures
  const playerRef = useRef(player);
  const envRef = useRef(env);
  const roomStateRef = useRef({
    inRoom: false,
    roomCode: null as string | null,
    peerId: '',
    callsign: 'RUNNER-01',
    joinedAt: 0,
    color: PEER_COLORS[0],
    hostPeerId: null as string | null,
    isHost: false,
    hostLocked: false,
    sessionName: 'SESSION',
    peers: [] as RoomPeer[],
  });

  const hostPeerId = useMemo(() => electHost(peers), [peers]);
  const isHost = Boolean(peerId && hostPeerId && peerId === hostPeerId);
  const inRoom = status === 'connected' && Boolean(roomCode);
  const isGuestLocked = inRoom && hostLocked && !isHost;

  const { setSuppressAutoAdvance, setHostControlsLocked } = player;
  const { setEnvControlsLocked } = env;

  useEffect(() => {
    playerRef.current = player;
    setSuppressAutoAdvance(inRoom && !isHost);
    setHostControlsLocked(isGuestLocked);
    setEnvControlsLocked(isGuestLocked);
  }, [
    player,
    setSuppressAutoAdvance,
    setHostControlsLocked,
    setEnvControlsLocked,
    inRoom,
    isHost,
    isGuestLocked,
  ]);

  useEffect(() => {
    envRef.current = env;
  }, [env]);

  useEffect(() => {
    statusRef.current = status;
    tapToSyncRef.current = tapToSyncPending;
    roomStateRef.current = {
      ...roomStateRef.current,
      inRoom,
      roomCode,
      peerId,
      callsign,
      hostPeerId,
      isHost,
      hostLocked,
      sessionName,
      peers,
    };
  }, [
    inRoom,
    roomCode,
    status,
    tapToSyncPending,
    peerId,
    callsign,
    hostPeerId,
    isHost,
    hostLocked,
    sessionName,
    peers,
  ]);

  const recordActivity = useCallback((rawText: string) => {
    const clean = sanitizeString(rawText, 72);
    if (!clean) return;
    setActivityLog((prev) => [
      { id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, text: clean, at: Date.now() },
      ...prev.slice(0, 4),
    ]);
  }, []);

  const pushToastQueue = useCallback((rawText: string, durationMs = 2500) => {
    const clean = sanitizeString(rawText, 72);
    if (!clean) return;
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setRoomToasts((prev) => {
      const trimmed = prev.length >= 3 ? prev.slice(prev.length - 2) : prev;
      return [...trimmed, { id, text: clean }];
    });
    const timer = setTimeout(() => {
      queueToastTimersRef.current.delete(id);
      setRoomToasts((prev) => prev.filter((item) => item.id !== id));
    }, durationMs);
    queueToastTimersRef.current.set(id, timer);
  }, []);

  const notifyPeerActivity = useCallback(
    (peerKey: string, text: string, cooldownMs = 1500) => {
      recordActivity(text);
      const now = performance.now();
      const prev = remoteActionToastGateRef.current.get(peerKey) ?? 0;
      if (now - prev >= cooldownMs) {
        remoteActionToastGateRef.current.set(peerKey, now);
        pushToastQueue(text, 2500);
      }
    },
    [recordActivity, pushToastQueue]
  );

  const showRoomToast = useCallback(
    (msg: string | null, durationMs = 2500) => {
      if (toastTimerRef.current) {
        clearTimeout(toastTimerRef.current);
        toastTimerRef.current = null;
      }
      setRoomToast(msg);
      if (msg && durationMs > 0) {
        pushToastQueue(msg, Math.min(durationMs, 2500));
        toastTimerRef.current = setTimeout(() => {
          setRoomToast(null);
          toastTimerRef.current = null;
        }, durationMs);
      }
    },
    [pushToastQueue]
  );

  // Hydrate persistent peerId + callsign on mount (microtask avoids sync setState in effect)
  useEffect(() => {
    let cancelled = false;
    let id = '';
    let cs = '';
    try {
      id = localStorage.getItem(STORAGE_LISTENER_ID_KEY) || '';
      if (!id) {
        id = crypto.randomUUID();
        localStorage.setItem(STORAGE_LISTENER_ID_KEY, id);
      }
      const savedCs = localStorage.getItem(STORAGE_CALLSIGN_KEY);
      if (savedCs) {
        cs = sanitizeCallsign(savedCs);
      } else {
        const randNum = String(Math.floor(Math.random() * 90 + 10));
        cs = `RUNNER-${randNum}`;
        localStorage.setItem(STORAGE_CALLSIGN_KEY, cs);
      }
    } catch {
      id = id || `peer_${Math.random().toString(36).slice(2, 10)}`;
      cs = cs || 'RUNNER-01';
    }
    roomStateRef.current.peerId = id;
    roomStateRef.current.callsign = cs;
    roomStateRef.current.color = colorForPeer(id);
    queueMicrotask(() => {
      if (cancelled) return;
      setPeerId(id);
      setCallsignState(cs);
      setRecentRooms(getRecentRooms());
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const nextLamportV = useCallback(() => {
    lamportRef.current += 1;
    return lamportRef.current;
  }, []);

  const acceptDomainVersion = useCallback(
    (domain: DomainName, v: number, from: string): boolean => {
      const wm = watermarksRef.current[domain];
      const newer = v > wm.v || (v === wm.v && from > wm.from);
      if (!newer) return false;
      watermarksRef.current[domain] = { v, from };
      lamportRef.current = Math.max(lamportRef.current, v);
      return true;
    },
    []
  );

  const sendBroadcast = useCallback(
    (event: IncomingEventName, payload: Record<string, unknown>) => {
      const ch = channelRef.current;
      if (!ch || !roomStateRef.current.inRoom) return;
      void ch.send({
        type: 'broadcast',
        event,
        payload,
      });
    },
    []
  );

  const buildSnapshotPayload = useCallback(() => {
    const p = playerRef.current;
    const e = envRef.current;
    const rs = roomStateRef.current;

    const currentAnchor: PlaybackAnchor = playbackAnchorRef.current ?? {
      trackId: p.currentTrack?.id || '',
      isPlaying: p.isPlaying,
      anchorPositionSec: p.getCurrentTime(),
      anchorEpochMs: roomNow(),
      speed: p.speed,
      shuffle: p.shuffle,
      repeatMode: p.repeatMode,
    };

    const serializedRoomTracks = p.roomTracks
      .map(serializeTrack)
      .filter((t): t is SerializedRoomTrack => Boolean(t));

    return {
      v: lamportRef.current,
      from: rs.peerId,
      hostLocked: rs.hostLocked,
      sessionName: rs.sessionName,
      sessionRev: sessionRevRef.current,
      sessionExpiresAt: sessionExpiresAtRef.current,
      roomTracks: serializedRoomTracks,
      playbackAnchor: currentAnchor,
      dspMode: p.dspMode,
      hallSlowdown: p.hallSlowdown,
      eq: p.eq,
      ambientMix: {
        levels: e.levels,
        isMuted: e.isMuted,
      },
      emergencyLampOn: e.emergencyLampOn,
      signalShield: p.signalShield,
    };
  }, []);

  const emitActivityPing = useCallback(
    (rawText: string) => {
      if (!roomStateRef.current.inRoom) return;
      const now = performance.now();
      const myLast = pingRateRef.current.get('__self__') ?? 0;
      if (now - myLast < 1200) return;
      pingRateRef.current.set('__self__', now);

      const text = sanitizeString(rawText, 64);
      if (!text) return;
      sendBroadcast('activity_ping', {
        from: roomStateRef.current.peerId,
        callsign: roomStateRef.current.callsign,
        text,
      });
    },
    [sendBroadcast]
  );

  const flushEnvPatch = useCallback(() => {
    if (envTrailTimerRef.current) {
      clearTimeout(envTrailTimerRef.current);
      envTrailTimerRef.current = null;
    }
    const patch = pendingEnvPatchRef.current;
    if (Object.keys(patch).length === 0) return;
    pendingEnvPatchRef.current = {};
    envLastSentMsRef.current = performance.now();

    const v = nextLamportV();
    sendBroadcast('env_update', {
      v,
      from: roomStateRef.current.peerId,
      patch,
    });
  }, [nextLamportV, sendBroadcast]);

  const queueEnvPatch = useCallback(
    (partial: EnvPatchPayload) => {
      if (!roomStateRef.current.inRoom) return;
      if (roomStateRef.current.hostLocked && !roomStateRef.current.isHost) return;

      pendingEnvPatchRef.current = { ...pendingEnvPatchRef.current, ...partial };
      const now = performance.now();
      const elapsed = now - envLastSentMsRef.current;

      if (elapsed >= ENV_THROTTLE_MS && !envTrailTimerRef.current) {
        // Leading send
        flushEnvPatch();
      } else if (!envTrailTimerRef.current) {
        // Trailing send preserves final slider value cleanly
        const remaining = Math.max(10, ENV_THROTTLE_MS - elapsed);
        envTrailTimerRef.current = setTimeout(() => {
          flushEnvPatch();
        }, remaining);
      }
    },
    [flushEnvPatch]
  );

  const buildSavedPayload = useCallback((): SavedSessionPayload => {
    const p = playerRef.current;
    const e = envRef.current;
    const savedQueue = buildSavedQueueFromTracks(p.tracks);
    const curId = p.currentTrack?.id || '';
    const savedTrackIds = new Set(savedQueue.map((item) => item.trackId));
    const currentTrackId = savedTrackIds.has(curId) ? curId : savedQueue[0]?.trackId || '';
    const positionSec =
      savedTrackIds.has(curId) && Number.isFinite(p.getCurrentTime())
        ? Math.max(0, p.getCurrentTime())
        : 0;

    return {
      queue: savedQueue,
      env: {
        dspMode: p.dspMode,
        eq: { ...p.eq },
        ambientMix: {
          levels: { ...e.levels },
          isMuted: e.isMuted,
        },
        emergencyLampOn: e.emergencyLampOn,
        signalShield: p.signalShield,
      },
      playback: {
        currentTrackId,
        positionSec,
        shuffle: p.shuffle,
        repeatMode: p.repeatMode,
        speed: p.speed,
      },
    };
  }, []);

  const performSessionSave = useCallback(
    async (isFinal = false) => {
      const rs = roomStateRef.current;
      if (!rs.inRoom || !rs.roomCode || !rs.isHost || pendingResumeRef.current) return;
      if (!isSupabaseConfigured || inFlightSaveRef.current) return;

      inFlightSaveRef.current = true;
      sessionSaveDirtyRef.current = false;
      try {
        const payload = buildSavedPayload();
        const res = await saveSession(rs.roomCode, rs.sessionName, payload, sessionRevRef.current);

        if (res.ok) {
          sessionRevRef.current = res.rev;
          setSessionRev(res.rev);
          const nextExp = new Date(Date.now() + 7 * 86_400_000).toISOString();
          sessionExpiresAtRef.current = nextExp;
          setSessionExpiresAt(nextExp);
          setRecentRooms(upsertRecentRoom(rs.roomCode, rs.sessionName));

          if (!isFinal && roomStateRef.current.inRoom) {
            const v = nextLamportV();
            sendBroadcast('session_meta', {
              v,
              from: rs.peerId,
              name: rs.sessionName,
              rev: res.rev,
              expiresAt: nextExp,
            });
          }
          return;
        }

        if (res.errorCode === 'REV_CONFLICT' && !isFinal) {
          // Failover reconciliation: adopt latest DB rev and keep local host state authoritative
          const latest = await getSession(rs.roomCode);
          if (latest.ok && latest.session) {
            sessionRevRef.current = latest.session.rev;
            setSessionRev(latest.session.rev);
            const retry = await saveSession(
              rs.roomCode,
              rs.sessionName,
              buildSavedPayload(),
              latest.session.rev
            );
            if (retry.ok) {
              sessionRevRef.current = retry.rev;
              setSessionRev(retry.rev);
              const nextExp = new Date(Date.now() + 7 * 86_400_000).toISOString();
              sessionExpiresAtRef.current = nextExp;
              setSessionExpiresAt(nextExp);
              return;
            }
          }
        }

        if (res.errorCode === 'TOO_FAST' && !isFinal) {
          sessionSaveDirtyRef.current = true;
          if (!sessionSaveTimerRef.current) {
            sessionSaveTimerRef.current = setTimeout(() => {
              sessionSaveTimerRef.current = null;
              if (sessionSaveDirtyRef.current) {
                void performSessionSave(false);
              }
            }, 3200);
          }
          return;
        }

        if (!isFinal && res.errorCode !== 'OFFLINE') {
          showRoomToast(res.message, 2500);
        }
      } finally {
        inFlightSaveRef.current = false;
      }
    },
    [buildSavedPayload, nextLamportV, sendBroadcast, showRoomToast]
  );

  const scheduleSessionAutosave = useCallback(() => {
    const rs = roomStateRef.current;
    if (!rs.inRoom || !rs.isHost || pendingResumeRef.current || !isSupabaseConfigured) return;
    sessionSaveDirtyRef.current = true;
    if (sessionSaveTimerRef.current) {
      clearTimeout(sessionSaveTimerRef.current);
    }
    sessionSaveTimerRef.current = setTimeout(() => {
      sessionSaveTimerRef.current = null;
      void performSessionSave(false);
    }, 2000);
  }, [performSessionSave]);

  // 30s periodic position save while playing + visibilitychange best-effort save (host only)
  useEffect(() => {
    if (!inRoom || !isHost) return;
    const interval = setInterval(() => {
      if (
        roomStateRef.current.inRoom &&
        roomStateRef.current.isHost &&
        !pendingResumeRef.current &&
        playerRef.current.isPlaying
      ) {
        void performSessionSave(false);
      }
    }, 30_000);

    const onVisibility = () => {
      if (
        document.visibilityState === 'hidden' &&
        roomStateRef.current.inRoom &&
        roomStateRef.current.isHost &&
        !pendingResumeRef.current
      ) {
        void performSessionSave(true);
      }
    };

    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [inRoom, isHost, performSessionSave]);

  // Register user-action listeners cleanly (never trigger broadcasts from React state effects!)
  useEffect(() => {
    const onPlayerUserAction = (action: RoomPlayerAction) => {
      if (!roomStateRef.current.inRoom) return;
      const rs = roomStateRef.current;
      if (rs.hostLocked && !rs.isHost) return;

      if (action.kind === 'playback') {
        const anchor: PlaybackAnchor = {
          trackId: action.trackId,
          isPlaying: action.isPlaying,
          anchorPositionSec: Math.max(0, action.anchorPositionSec),
          anchorEpochMs: roomNow(),
          speed: action.speed,
          shuffle: action.shuffle,
          repeatMode: action.repeatMode,
        };
        playbackAnchorRef.current = anchor;
        const v = nextLamportV();
        sendBroadcast('playback_update', {
          ...anchor,
          v,
          from: rs.peerId,
        });
        scheduleSessionAutosave();
      } else if (action.kind === 'dsp_eq') {
        const patch: EnvPatchPayload = {};
        if (action.changedKeys.includes('dspMode')) patch.dspMode = action.dspMode;
        if (action.changedKeys.includes('hallSlowdown')) patch.hallSlowdown = action.hallSlowdown;
        if (action.changedKeys.includes('eqLow')) patch.eqLow = action.eq.low;
        if (action.changedKeys.includes('eqMid')) patch.eqMid = action.eq.mid;
        if (action.changedKeys.includes('eqHigh')) patch.eqHigh = action.eq.high;
        queueEnvPatch(patch);
        scheduleSessionAutosave();
      } else if (action.kind === 'signal_shield') {
        queueEnvPatch({ signalShield: action.signalShield });
        scheduleSessionAutosave();
      } else if (action.kind === 'queue_add') {
        const serialized = serializeTrack(action.track);
        if (!serialized) return;
        const v = nextLamportV();
        sendBroadcast('queue_update', {
          action: 'add',
          track: serialized,
          v,
          from: rs.peerId,
        });
        emitActivityPing(`${rs.callsign} SPLICED ${serialized.title.slice(0, 22)}`);
        scheduleSessionAutosave();
      } else if (action.kind === 'queue_remove') {
        const v = nextLamportV();
        if (action.storagePath) {
          void deleteRoomTrack(action.storagePath);
        }
        sendBroadcast('queue_update', {
          action: 'remove',
          trackId: action.trackId,
          v,
          from: rs.peerId,
        });
        scheduleSessionAutosave();
      }
    };

    const onEnvUserAction = (action: RoomEnvAction) => {
      if (!roomStateRef.current.inRoom) return;
      const patch: EnvPatchPayload = {};
      for (const key of action.changedKeys) {
        if (key === 'ambientMuted') patch.ambientMuted = action.isMuted;
        else if (key === 'emergencyLampOn') patch.emergencyLampOn = action.emergencyLampOn;
        else patch[key] = action.levels[key];
      }
      queueEnvPatch(patch);
      scheduleSessionAutosave();
    };

    player.registerRoomPlayerListener(onPlayerUserAction);
    env.registerRoomEnvListener(onEnvUserAction);

    return () => {
      player.registerRoomPlayerListener(null);
      env.registerRoomEnvListener(null);
    };
  }, [player, env, nextLamportV, sendBroadcast, queueEnvPatch, emitActivityPing, scheduleSessionAutosave]);

  const markControlDragging = useCallback(
    (
      control:
        | RoomEnvControlKey
        | 'eqLow'
        | 'eqMid'
        | 'eqHigh'
        | 'dspMode'
        | 'hallSlowdown'
        | 'signalShield',
      active: boolean
    ) => {
      const existing = dragGuardsRef.current.get(control);
      dragGuardsRef.current.set(control, {
        active,
        releasedAtMs: active ? existing?.releasedAtMs ?? 0 : performance.now(),
      });
    },
    []
  );

  const isControlProtected = useCallback((control: string): boolean => {
    const entry = dragGuardsRef.current.get(control);
    if (!entry) return false;
    if (entry.active) return true;
    return performance.now() - entry.releasedAtMs < DRAG_IGNORE_AFTER_RELEASE_MS;
  }, []);

  const installTapToSyncRetry = useCallback((retryFn: () => Promise<void>) => {
    if (gestureRetryCleanupRef.current) {
      gestureRetryCleanupRef.current();
      gestureRetryCleanupRef.current = null;
    }
    tapToSyncRef.current = true;
    setTapToSyncPending(true);
    showRoomToast('TAP TO SYNC', 0);
    playerRef.current.showPlaybackToast('TAP TO SYNC', 0);

    const onGesture = () => {
      if (gestureRetryCleanupRef.current) {
        gestureRetryCleanupRef.current();
        gestureRetryCleanupRef.current = null;
      }
      tapToSyncRef.current = false;
      setTapToSyncPending(false);
      showRoomToast(null);
      playerRef.current.showPlaybackToast(null);
      void retryFn();
    };

    window.addEventListener('pointerdown', onGesture, { once: true });
    window.addEventListener('keydown', onGesture, { once: true });

    gestureRetryCleanupRef.current = () => {
      window.removeEventListener('pointerdown', onGesture);
      window.removeEventListener('keydown', onGesture);
    };
  }, [showRoomToast]);

  const applyValidatedPlaybackAnchor = useCallback(
    async (anchor: PlaybackAnchor) => {
      playbackAnchorRef.current = anchor;
      const p = playerRef.current;

      await p.applyRemotePlayback({
        trackId: anchor.trackId,
        isPlaying: anchor.isPlaying,
        speed: anchor.speed,
        shuffle: anchor.shuffle,
        repeatMode: anchor.repeatMode,
        computeExpectedPos: () => {
          const cur = playerRef.current;
          const rate =
            cur.dspMode === 'hall' && cur.hallSlowdown ? anchor.speed * 0.94 : anchor.speed;
          if (!anchor.isPlaying) return anchor.anchorPositionSec;
          const elapsed = Math.max(0, (roomNow() - anchor.anchorEpochMs) / 1000);
          return anchor.anchorPositionSec + elapsed * rate;
        },
        onAutoplayBlocked: (retryFn) => {
          installTapToSyncRetry(retryFn);
        },
      });
    },
    [installTapToSyncRetry]
  );

  const pushCurrentSyncStatus = useCallback(() => {
    const rs = roomStateRef.current;
    const p = playerRef.current;
    const clock = getRoomClockState();
    const anchor = playbackAnchorRef.current;
    const online = typeof navigator === 'undefined' ? true : navigator.onLine;
    const currentTrackMatches = Boolean(anchor?.trackId && p.currentTrack?.id === anchor.trackId);

    const nextState = deriveSyncStatus({
      inRoom: rs.inRoom,
      connectionStatus: statusRef.current,
      channelState: channelStateRef.current,
      online,
      hasSnapshot: snapshotReceivedRef.current || rs.isHost,
      clockSynced: clock.synced,
      isClockSyncing: clock.syncing,
      isBuffering: p.isBuffering(),
      tapToSyncPending: tapToSyncRef.current,
      hasAnchor: Boolean(anchor?.trackId),
      anchorIsPlaying: Boolean(anchor?.isPlaying),
      isPlaying: p.isPlaying,
      currentTrackMatches,
      driftMs: lastDriftMedianRef.current,
    });

    const hostPeer = rs.peers.find((peer) => peer.peerId === rs.hostPeerId);
    updateSyncStatusStore({
      state: nextState,
      driftMs: lastDriftMedianRef.current,
      clockOffsetMs: Math.round(clock.offsetMs),
      rttMs: Math.round(clock.lastRttMs),
      channelState: channelStateRef.current,
      hostCallsign: hostPeer?.callsign || (rs.isHost ? rs.callsign : ''),
      hasAnchor: Boolean(anchor?.trackId),
    });

    const nowMs = performance.now();
    const sr = syncReportStateRef.current;
    if (rs.inRoom && nextState !== sr.lastState && nowMs - sr.lastSentAt >= 2000) {
      sr.lastState = nextState;
      sr.lastSentAt = nowMs;
      sendBroadcast('sync_report', {
        from: rs.peerId,
        state: nextState,
        driftMs: Math.max(-60000, Math.min(60000, Math.round(lastDriftMedianRef.current))),
      });
    }
  }, [sendBroadcast]);

  const emitRateLimitedSignalToast = useCallback(
    (kind: 'lost' | 'restored') => {
      const now = performance.now();
      if (kind === 'lost') {
        if (now - lastSignalLostToastAtRef.current < 10_000) return;
        lastSignalLostToastAtRef.current = now;
        showRoomToast('SIGNAL LOST', 2500);
      } else {
        if (now - lastSignalRestoredToastAtRef.current < 10_000) return;
        lastSignalRestoredToastAtRef.current = now;
        showRoomToast('SIGNAL RESTORED', 2500);
      }
    },
    [showRoomToast]
  );

  // 2-second continuous playback drift measurement (median of last 3), 5s sync_report heartbeat, & reconnect hooks
  useEffect(() => {
    if (!inRoom) {
      resetSyncStatusStore();
      return;
    }

    pushCurrentSyncStatus();

    const runDriftCheck = () => {
      const p = playerRef.current;
      const anchor = playbackAnchorRef.current;

      if (anchor && anchor.isPlaying && p.isPlaying && !p.isBuffering() && p.currentTrack?.id === anchor.trackId) {
        const effectiveRate =
          p.dspMode === 'hall' && p.hallSlowdown ? anchor.speed * 0.94 : anchor.speed;
        const expected =
          anchor.anchorPositionSec +
          Math.max(0, (roomNow() - anchor.anchorEpochMs) / 1000) * effectiveRate;
        const actual = p.getCurrentTime();
        const driftSec = actual - expected;
        const driftMs = Math.max(-60000, Math.min(60000, Math.round(driftSec * 1000)));

        const samples = driftSamplesRef.current;
        samples.push(driftMs);
        if (samples.length > 3) samples.shift();
        const sorted = [...samples].sort((a, b) => a - b);
        lastDriftMedianRef.current = sorted[Math.floor(sorted.length / 2)] ?? driftMs;

        const absDrift = Math.abs(driftSec);
        if (absDrift < 0.04) {
          p.setPlaybackRate(effectiveRate);
        } else if (absDrift <= 0.65) {
          p.setPlaybackRate(effectiveRate * (driftSec > 0 ? 0.97 : 1.03));
        } else {
          p.seekSilent(expected);
          p.setPlaybackRate(effectiveRate);
        }
      } else if (!anchor || !anchor.isPlaying) {
        lastDriftMedianRef.current = 0;
        driftSamplesRef.current = [];
      }

      pushCurrentSyncStatus();
    };

    const driftTimer = setInterval(runDriftCheck, DRIFT_CHECK_INTERVAL_MS);

    const heartbeatTimer = setInterval(() => {
      const rs = roomStateRef.current;
      if (!rs.inRoom) return;
      pushCurrentSyncStatus();
      const nowMs = performance.now();
      const stateNow = syncReportStateRef.current.lastState;
      syncReportStateRef.current.lastSentAt = nowMs;
      sendBroadcast('sync_report', {
        from: rs.peerId,
        state: stateNow,
        driftMs: Math.max(-60000, Math.min(60000, Math.round(lastDriftMedianRef.current))),
      });
    }, 5000);

    const handleOnline = () => {
      emitRateLimitedSignalToast('restored');
      void syncRoomClock().then(() => {
        runDriftCheck();
      });
      const rs = roomStateRef.current;
      if (
        rs.inRoom &&
        !rs.isHost &&
        rs.peers.length > 1 &&
        performance.now() - lastSnapshotAtRef.current > 10_000
      ) {
        sendBroadcast('request_state', { from: rs.peerId });
      }
      pushCurrentSyncStatus();
    };

    const handleOffline = () => {
      emitRateLimitedSignalToast('lost');
      pushCurrentSyncStatus();
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && roomStateRef.current.inRoom) {
        void syncRoomClock().then(() => {
          runDriftCheck();
        });
        const rs = roomStateRef.current;
        if (
          !rs.isHost &&
          rs.peers.length > 1 &&
          performance.now() - lastSnapshotAtRef.current > 10_000
        ) {
          sendBroadcast('request_state', { from: rs.peerId });
        }
      }
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      clearInterval(driftTimer);
      clearInterval(heartbeatTimer);
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [inRoom, pushCurrentSyncStatus, sendBroadcast, emitRateLimitedSignalToast]);

  // Cursor transmission: ONLY when local flashlightOn is active, plus 1 final cursor_update when turned off
  useEffect(() => {
    if (!inRoom) {
      if (cursorTimerRef.current) {
        clearTimeout(cursorTimerRef.current);
        cursorTimerRef.current = null;
      }
      cursorStateRef.current.wasFlashOn = false;
      return;
    }

    const getCursorIntervalMs = () => {
      const count = roomStateRef.current.peers.length;
      if (count >= 4) return 360; // Keeps 4-peer worst-case cursor fanout < 60 msgs/sec
      if (count === 3) return 220;
      return 120; // <= 10 Hz
    };

    const emitCursor = (qx: number, qy: number, flashOn: boolean) => {
      const rs = roomStateRef.current;
      if (!rs.inRoom) return;
      cursorStateRef.current.lastX = qx;
      cursorStateRef.current.lastY = qy;
      cursorStateRef.current.lastSentAt = performance.now();
      sendBroadcast('cursor_update', {
        from: rs.peerId,
        x: qx,
        y: qy,
        flashlightOn: flashOn,
      });
    };

    if (!env.flashlightOn) {
      if (cursorTimerRef.current) {
        clearTimeout(cursorTimerRef.current);
        cursorTimerRef.current = null;
      }
      if (cursorStateRef.current.wasFlashOn) {
        cursorStateRef.current.wasFlashOn = false;
        const lx = cursorStateRef.current.lastX >= 0 ? cursorStateRef.current.lastX : 0.5;
        const ly = cursorStateRef.current.lastY >= 0 ? cursorStateRef.current.lastY : 0.5;
        emitCursor(lx, ly, false);
      }
      return;
    }

    cursorStateRef.current.wasFlashOn = true;

    const onPointerMove = (e: PointerEvent) => {
      const w = Math.max(1, window.innerWidth);
      const h = Math.max(1, window.innerHeight);
      const nx = Math.max(0, Math.min(1, e.clientX / w));
      const ny = Math.max(0, Math.min(1, e.clientY / h));
      const qx = Math.round(nx / 0.005) * 0.005;
      const qy = Math.round(ny / 0.005) * 0.005;

      const cs = cursorStateRef.current;
      if (Math.abs(qx - cs.lastX) < 0.005 && Math.abs(qy - cs.lastY) < 0.005) {
        return;
      }

      pendingCursorPosRef.current = { x: qx, y: qy };
      const interval = getCursorIntervalMs();
      const elapsed = performance.now() - cs.lastSentAt;

      if (elapsed >= interval && !cursorTimerRef.current) {
        pendingCursorPosRef.current = null;
        emitCursor(qx, qy, true);
      } else if (!cursorTimerRef.current) {
        cursorTimerRef.current = setTimeout(() => {
          cursorTimerRef.current = null;
          const pending = pendingCursorPosRef.current;
          pendingCursorPosRef.current = null;
          if (pending && roomStateRef.current.inRoom && envRef.current.flashlightOn) {
            emitCursor(pending.x, pending.y, true);
          }
        }, Math.max(15, interval - elapsed));
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      if (cursorTimerRef.current) {
        clearTimeout(cursorTimerRef.current);
        cursorTimerRef.current = null;
      }
    };
  }, [inRoom, env.flashlightOn, sendBroadcast]);

  const leaveRoom = useCallback(async () => {
    const leavingCode = roomStateRef.current.roomCode;
    const wasHost = roomStateRef.current.inRoom && roomStateRef.current.isHost;
    const hadPendingResume = Boolean(pendingResumeRef.current);

    if (sessionSaveTimerRef.current) {
      clearTimeout(sessionSaveTimerRef.current);
      sessionSaveTimerRef.current = null;
    }

    if (wasHost && leavingCode && !hadPendingResume) {
      await performSessionSave(true);
    }
    if (leavingCode) {
      setRecentRooms(upsertRecentRoom(leavingCode, roomStateRef.current.sessionName));
    }

    if (reqStateTimerRef.current) {
      clearInterval(reqStateTimerRef.current);
      reqStateTimerRef.current = null;
    }
    if (fallbackSnapshotTimerRef.current) {
      clearTimeout(fallbackSnapshotTimerRef.current);
      fallbackSnapshotTimerRef.current = null;
    }
    if (envTrailTimerRef.current) {
      clearTimeout(envTrailTimerRef.current);
      envTrailTimerRef.current = null;
    }
    if (gestureRetryCleanupRef.current) {
      gestureRetryCleanupRef.current();
      gestureRetryCleanupRef.current = null;
    }
    for (const timer of threatTimersRef.current) {
      clearTimeout(timer);
    }
    threatTimersRef.current = [];

    if (roomStateRef.current.inRoom && cursorStateRef.current.wasFlashOn) {
      cursorStateRef.current.wasFlashOn = false;
      sendBroadcast('cursor_update', {
        from: roomStateRef.current.peerId,
        x: 0.5,
        y: 0.5,
        flashlightOn: false,
      });
    }

    const ch = channelRef.current;
    channelRef.current = null;
    subscribedRef.current = false;
    hasSubscribedOnceRef.current = false;
    initialPresenceCheckedRef.current = false;
    channelStateRef.current = 'IDLE';
    lastSnapshotAtRef.current = 0;
    driftSamplesRef.current = [];
    lastDriftMedianRef.current = 0;
    tapToSyncRef.current = false;
    statusRef.current = 'idle';
    syncReportStateRef.current = { lastState: 'SOLO', lastSentAt: 0 };
    resetSyncStatusStore();
    if (ch) {
      try {
        await ch.untrack();
      } catch {}
      try {
        const supabase = await getSupabase();
        await supabase?.removeChannel(ch);
      } catch {}
    }

    clockStopRef.current?.();
    clockStopRef.current = null;

    remotePeersRef.current.clear();
    peerRateRef.current.clear();
    pingRateRef.current.clear();
    dragGuardsRef.current.clear();
    remoteActionToastGateRef.current.clear();
    queueToastTimersRef.current.forEach((timer) => clearTimeout(timer));
    queueToastTimersRef.current.clear();
    pendingEnvPatchRef.current = {};
    playbackAnchorRef.current = null;
    snapshotReceivedRef.current = false;
    pendingResumeRef.current = null;
    sessionRevRef.current = 0;
    sessionExpiresAtRef.current = null;
    sessionSaveDirtyRef.current = false;
    roomStateRef.current.inRoom = false;
    roomStateRef.current.roomCode = null;
    roomStateRef.current.sessionName = 'SESSION';
    playerRef.current.setSuppressAutoAdvance(false);
    playerRef.current.applyRemoteRoomTracks([]);

    updateUrlRoomParam(null);
    setRoomCode(null);
    setPeers([]);
    setHostLocked(false);
    setSessionNameState('SESSION');
    setSessionRev(0);
    setSessionExpiresAt(null);
    setPendingResumeSession(null);
    setIsResolvingResume(false);
    setTapToSyncPending(false);
    setActivityLog([]);
    setRoomToasts([]);
    setPeerSyncReports({});
    setIsUploadingRoomTrack(false);
    setUploadProgressPct(0);
    setUploadStatusText(null);
    setStatus('idle');
    setErrorMessage(null);
  }, [performSessionSave, sendBroadcast]);

  const checkPeerRateLimit = useCallback((fromPeerId: string): boolean => {
    const now = performance.now();
    const rec = peerRateRef.current.get(fromPeerId);
    if (!rec || now - rec.windowStartMs >= 1000) {
      peerRateRef.current.set(fromPeerId, { windowStartMs: now, count: 1 });
      return true;
    }
    rec.count += 1;
    return rec.count <= MAX_INCOMING_MSGS_PER_SEC;
  }, []);

  const handleIncomingBroadcast = useCallback(
    (activeCode: string, event: string, rawPayload: unknown) => {
      if (!KNOWN_EVENTS.has(event as IncomingEventName)) return;
      if (!rawPayload || typeof rawPayload !== 'object') return;
      const payload = rawPayload as Record<string, unknown>;

      // Security note: 'from' identity over Supabase public Broadcast is self-asserted (friends-level trust).
      const from = sanitizeString(payload.from, 64);
      if (!from || from === roomStateRef.current.peerId) return;
      if (!checkPeerRateLimit(from)) return;

      const rs = roomStateRef.current;

      if (event === 'request_state') {
        if (rs.isHost) {
          sendBroadcast('sync_snapshot', buildSnapshotPayload());
        } else {
          if (fallbackSnapshotTimerRef.current) clearTimeout(fallbackSnapshotTimerRef.current);
          const jitter = 250 + Math.random() * 450;
          fallbackSnapshotTimerRef.current = setTimeout(() => {
            fallbackSnapshotTimerRef.current = null;
            if (roomStateRef.current.inRoom) {
              sendBroadcast('sync_snapshot', buildSnapshotPayload());
            }
          }, jitter);
        }
        return;
      }

      if (event === 'cursor_update') {
        const peerInfo = rs.peers.find((p) => p.peerId === from);
        if (!peerInfo) return;
        const x = clamp(payload.x, 0, 1, 0.5);
        const y = clamp(payload.y, 0, 1, 0.5);
        const flashlightOn = Boolean(payload.flashlightOn);
        remotePeersRef.current.set(from, {
          peerId: from,
          callsign: peerInfo.callsign,
          color: peerInfo.color,
          x,
          y,
          flashlightOn,
          updatedAt: performance.now(),
        });
        return;
      }

      if (event === 'activity_ping') {
        const now = performance.now();
        const prevPing = pingRateRef.current.get(from) ?? 0;
        if (now - prevPing < 1200) return;
        pingRateRef.current.set(from, now);
        const text = sanitizeString(payload.text, 64);
        if (text) {
          recordActivity(text);
          showRoomToast(text, 2500);
        }
        return;
      }

      if (event === 'sync_report') {
        const rawState = sanitizeString(payload.state, 24) as SyncState;
        if (!VALID_SYNC_STATES.has(rawState)) return;
        const driftMs = Math.round(clamp(payload.driftMs, -60000, 60000, 0));
        const now = performance.now();
        setPeerSyncReports((prev) => {
          const existing = prev[from];
          if (
            existing &&
            existing.state === rawState &&
            Math.abs(existing.driftMs - driftMs) < 25 &&
            now - existing.updatedAt < 4500
          ) {
            return prev;
          }
          return {
            ...prev,
            [from]: { state: rawState, driftMs, updatedAt: now },
          };
        });
        return;
      }

      const v = clamp(payload.v, 0, Number.MAX_SAFE_INTEGER, -1);
      if (v < 0 || !Number.isInteger(v)) return;

      if (event === 'sync_snapshot') {
        // Cancel any pending fallback reply timer since a fresh snapshot just arrived
        if (fallbackSnapshotTimerRef.current) {
          clearTimeout(fallbackSnapshotTimerRef.current);
          fallbackSnapshotTimerRef.current = null;
        }
        snapshotReceivedRef.current = true;
        lastSnapshotAtRef.current = performance.now();
        if (reqStateTimerRef.current) {
          clearInterval(reqStateTimerRef.current);
          reqStateTimerRef.current = null;
        }

        if (!acceptDomainVersion('playback', v, from)) return;
        acceptDomainVersion('queue', v, from);
        acceptDomainVersion('env', v, from);

        const nextLocked = Boolean(payload.hostLocked);
        setHostLocked(nextLocked);
        roomStateRef.current.hostLocked = nextLocked;

        if (typeof payload.sessionName === 'string') {
          const cleanSessionName = sanitizeSessionName(payload.sessionName, activeCode);
          setSessionNameState(cleanSessionName);
          roomStateRef.current.sessionName = cleanSessionName;
          setRecentRooms(upsertRecentRoom(activeCode, cleanSessionName));
        }
        if (typeof payload.sessionRev === 'number' && Number.isFinite(payload.sessionRev)) {
          const nextRev = Math.max(0, Math.round(payload.sessionRev));
          if (nextRev > sessionRevRef.current) {
            sessionRevRef.current = nextRev;
            setSessionRev(nextRev);
          }
        }
        if (typeof payload.sessionExpiresAt === 'string' && payload.sessionExpiresAt) {
          sessionExpiresAtRef.current = payload.sessionExpiresAt;
          setSessionExpiresAt(payload.sessionExpiresAt);
        }

        const rawTracks = Array.isArray(payload.roomTracks) ? payload.roomTracks : [];
        const parsedTracks = rawTracks
          .map((item) => deserializeRoomTrack(item, activeCode))
          .filter((t): t is Track => Boolean(t));
        playerRef.current.applyRemoteRoomTracks(parsedTracks);

        const dspMode = VALID_MODES.has(payload.dspMode as RadioDspMode)
          ? (payload.dspMode as RadioDspMode)
          : 'direct';
        const hallSlowdown = payload.hallSlowdown !== undefined ? Boolean(payload.hallSlowdown) : true;
        const eqObj =
          payload.eq && typeof payload.eq === 'object'
            ? (payload.eq as Record<string, unknown>)
            : {};
        const eqVals: EqSettings = {
          low: clamp(eqObj.low, -12, 12, 0),
          mid: clamp(eqObj.mid, -12, 12, 0),
          high: clamp(eqObj.high, -12, 12, 0),
        };
        playerRef.current.applyRemoteDspEq({ dspMode, hallSlowdown, eq: eqVals });
        if (payload.signalShield !== undefined) {
          playerRef.current.applyRemoteSignalShield(Boolean(payload.signalShield));
        }

        const ambObj =
          payload.ambientMix && typeof payload.ambientMix === 'object'
            ? (payload.ambientMix as Record<string, unknown>)
            : {};
        const levelsObj =
          ambObj.levels && typeof ambObj.levels === 'object'
            ? (ambObj.levels as Record<string, unknown>)
            : {};
        const levels: AmbientLevels = {
          rain: clamp(levelsObj.rain, 0, 1, 0),
          wind: clamp(levelsObj.wind, 0, 1, 0),
          hiss: clamp(levelsObj.hiss, 0, 1, 0),
          rumble: clamp(levelsObj.rumble, 0, 1, 0),
        };
        envRef.current.applyRemoteEnvironment({
          levels,
          isMuted: Boolean(ambObj.isMuted),
          emergencyLampOn:
            payload.emergencyLampOn !== undefined ? Boolean(payload.emergencyLampOn) : true,
        });

        const anchorRaw =
          payload.playbackAnchor && typeof payload.playbackAnchor === 'object'
            ? (payload.playbackAnchor as Record<string, unknown>)
            : null;
        if (anchorRaw) {
          const trackId = sanitizeString(anchorRaw.trackId, 64);
          const repeatRaw = anchorRaw.repeatMode;
          const repeatMode: RepeatMode =
            repeatRaw === 'off' || repeatRaw === 'all' || repeatRaw === 'one' ? repeatRaw : 'all';
          if (trackId) {
            void applyValidatedPlaybackAnchor({
              trackId,
              isPlaying: Boolean(anchorRaw.isPlaying),
              anchorPositionSec: clamp(anchorRaw.anchorPositionSec, 0, 86400, 0),
              anchorEpochMs: clamp(anchorRaw.anchorEpochMs, 0, Number.MAX_SAFE_INTEGER, roomNow()),
              speed: clamp(anchorRaw.speed, 0.5, 2, 1),
              shuffle: Boolean(anchorRaw.shuffle),
              repeatMode,
            });
          }
        }
        return;
      }

      if (event === 'host_lock') {
        if (from !== rs.hostPeerId) return;
        if (!acceptDomainVersion('lock', v, from)) return;
        const locked = Boolean(payload.hostLocked);
        setHostLocked(locked);
        roomStateRef.current.hostLocked = locked;
        const msg = locked ? 'HOST LOCKED ROOM CONTROLS' : 'HOST UNLOCKED ROOM CONTROLS';
        recordActivity(msg);
        showRoomToast(msg, 2500);
        return;
      }

      if (event === 'session_meta') {
        if (from !== rs.hostPeerId) return;
        const nextName = sanitizeSessionName(payload.name, activeCode);
        setSessionNameState(nextName);
        roomStateRef.current.sessionName = nextName;
        setRecentRooms(upsertRecentRoom(activeCode, nextName));
        if (typeof payload.rev === 'number' && Number.isFinite(payload.rev)) {
          const nextRev = Math.max(sessionRevRef.current, Math.round(payload.rev));
          sessionRevRef.current = nextRev;
          setSessionRev(nextRev);
        }
        if (typeof payload.expiresAt === 'string' && payload.expiresAt) {
          sessionExpiresAtRef.current = payload.expiresAt;
          setSessionExpiresAt(payload.expiresAt);
        }
        return;
      }

      if (event === 'threat_event') {
        if (from !== rs.hostPeerId) return;
        if (!acceptDomainVersion('threat', v, from)) return;
        if (playerRef.current.signalShield) return;

        const lvlRaw = clamp(payload.level, 0, 3, 0);
        if (lvlRaw !== 0 && lvlRaw !== 1 && lvlRaw !== 2 && lvlRaw !== 3) return;
        const level = lvlRaw as ThreatLevel;
        const startAtRoomMs = clamp(
          payload.startAtRoomMs,
          0,
          Number.MAX_SAFE_INTEGER,
          roomNow()
        );
        const delayMs = Math.max(0, startAtRoomMs - roomNow());
        notifyPeerActivity('__threat__', `HOST TRIGGERED THREAT LVL ${level}`, 1500);
        const timer = setTimeout(() => {
          if (!roomStateRef.current.inRoom || playerRef.current.signalShield) return;
          threatHandlersRef.current?.applyRemoteThreat(level);
        }, delayMs);
        threatTimersRef.current.push(timer);
        return;
      }

      // Host-lock enforcement for room controls
      if (rs.hostLocked && from !== rs.hostPeerId) return;

      const peerCs = rs.peers.find((peer) => peer.peerId === from)?.callsign || 'PEER';

      if (event === 'playback_update') {
        if (!acceptDomainVersion('playback', v, from)) return;
        const trackId = sanitizeString(payload.trackId, 64);
        if (!trackId) return;
        const repeatRaw = payload.repeatMode;
        const repeatMode: RepeatMode =
          repeatRaw === 'off' || repeatRaw === 'all' || repeatRaw === 'one' ? repeatRaw : 'all';

        const playingFlag = Boolean(payload.isPlaying);
        notifyPeerActivity(
          from,
          `${peerCs} ${playingFlag ? 'PLAYING TAPE' : 'PAUSED TAPE'}`,
          1400
        );

        void applyValidatedPlaybackAnchor({
          trackId,
          isPlaying: playingFlag,
          anchorPositionSec: clamp(payload.anchorPositionSec, 0, 86400, 0),
          anchorEpochMs: clamp(payload.anchorEpochMs, 0, Number.MAX_SAFE_INTEGER, roomNow()),
          speed: clamp(payload.speed, 0.5, 2, 1),
          shuffle: Boolean(payload.shuffle),
          repeatMode,
        });
        return;
      }

      if (event === 'queue_update') {
        if (!acceptDomainVersion('queue', v, from)) return;
        const action = payload.action;
        if (action === 'add') {
          const track = deserializeRoomTrack(payload.track, activeCode);
          if (!track) return;
          playerRef.current.applyRemoteQueueChange('add', track);
          notifyPeerActivity(from, `${peerCs} SHARED // ${track.title.slice(0, 22)}`, 800);
        } else if (action === 'remove') {
          const trackId = sanitizeString(payload.trackId, 64);
          if (!trackId) return;
          playerRef.current.applyRemoteQueueChange('remove', undefined, trackId);
          notifyPeerActivity(from, `${peerCs} REMOVED ROOM TAPE`, 800);
        }
        return;
      }

      if (event === 'env_update') {
        if (!acceptDomainVersion('env', v, from)) return;
        const patchRaw =
          payload.patch && typeof payload.patch === 'object'
            ? (payload.patch as Record<string, unknown>)
            : null;
        if (!patchRaw) return;

        const p = playerRef.current;
        const e = envRef.current;
        const dspPatch: { dspMode?: RadioDspMode; hallSlowdown?: boolean; eq?: EqSettings } = {};
        let hasDspPatch = false;

        if (
          patchRaw.dspMode !== undefined &&
          !isControlProtected('dspMode') &&
          VALID_MODES.has(patchRaw.dspMode as RadioDspMode)
        ) {
          dspPatch.dspMode = patchRaw.dspMode as RadioDspMode;
          hasDspPatch = true;
        }
        if (patchRaw.hallSlowdown !== undefined && !isControlProtected('hallSlowdown')) {
          dspPatch.hallSlowdown = Boolean(patchRaw.hallSlowdown);
          hasDspPatch = true;
        }
        const nextEq: EqSettings = { ...p.eq };
        let eqChanged = false;
        if (patchRaw.eqLow !== undefined && !isControlProtected('eqLow')) {
          nextEq.low = clamp(patchRaw.eqLow, -12, 12, nextEq.low);
          eqChanged = true;
        }
        if (patchRaw.eqMid !== undefined && !isControlProtected('eqMid')) {
          nextEq.mid = clamp(patchRaw.eqMid, -12, 12, nextEq.mid);
          eqChanged = true;
        }
        if (patchRaw.eqHigh !== undefined && !isControlProtected('eqHigh')) {
          nextEq.high = clamp(patchRaw.eqHigh, -12, 12, nextEq.high);
          eqChanged = true;
        }
        if (eqChanged) {
          dspPatch.eq = nextEq;
          hasDspPatch = true;
        }
        if (hasDspPatch) p.applyRemoteDspEq(dspPatch);

        let shieldApplied = false;
        if (patchRaw.signalShield !== undefined && !isControlProtected('signalShield')) {
          p.applyRemoteSignalShield(Boolean(patchRaw.signalShield));
          shieldApplied = true;
        }

        const levelsPatch: Partial<AmbientLevels> = {};
        let hasLevelsPatch = false;
        if (patchRaw.rain !== undefined && !isControlProtected('rain')) {
          levelsPatch.rain = clamp(patchRaw.rain, 0, 1, e.levels.rain);
          hasLevelsPatch = true;
        }
        if (patchRaw.wind !== undefined && !isControlProtected('wind')) {
          levelsPatch.wind = clamp(patchRaw.wind, 0, 1, e.levels.wind);
          hasLevelsPatch = true;
        }
        if (patchRaw.hiss !== undefined && !isControlProtected('hiss')) {
          levelsPatch.hiss = clamp(patchRaw.hiss, 0, 1, e.levels.hiss);
          hasLevelsPatch = true;
        }
        if (patchRaw.rumble !== undefined && !isControlProtected('rumble')) {
          levelsPatch.rumble = clamp(patchRaw.rumble, 0, 1, e.levels.rumble);
          hasLevelsPatch = true;
        }

        const envApply: {
          levels?: Partial<AmbientLevels>;
          isMuted?: boolean;
          emergencyLampOn?: boolean;
        } = {};
        if (hasLevelsPatch) envApply.levels = levelsPatch;
        if (patchRaw.ambientMuted !== undefined && !isControlProtected('ambientMuted')) {
          envApply.isMuted = Boolean(patchRaw.ambientMuted);
        }
        if (patchRaw.emergencyLampOn !== undefined && !isControlProtected('emergencyLampOn')) {
          envApply.emergencyLampOn = Boolean(patchRaw.emergencyLampOn);
        }
        const hasEnvApply =
          envApply.levels !== undefined ||
          envApply.isMuted !== undefined ||
          envApply.emergencyLampOn !== undefined;
        if (hasEnvApply) {
          e.applyRemoteEnvironment(envApply);
        }
        if (hasDspPatch || shieldApplied || hasEnvApply) {
          notifyPeerActivity(from, `${peerCs} ADJUSTED ROOM MIX`, 2200);
        }
      }
    },
    [
      checkPeerRateLimit,
      sendBroadcast,
      buildSnapshotPayload,
      showRoomToast,
      recordActivity,
      notifyPeerActivity,
      acceptDomainVersion,
      applyValidatedPlaybackAnchor,
      isControlProtected,
    ]
  );

  const joinRoom = useCallback(
    async (rawCode: string): Promise<boolean> => {
      if (!isSupabaseConfigured) {
        setStatus('error');
        setErrorMessage(ROOMS_OFFLINE_LABEL);
        return false;
      }

      const validCode = normalizeRoomCode(rawCode);
      if (!validCode) {
        setStatus('error');
        setErrorMessage('INVALID ROOM CODE');
        return false;
      }

      await leaveRoom();
      setStatus('joining');
      setErrorMessage(null);
      setRoomCode(validCode);
      const defaultName = `SESSION ${validCode}`;
      setSessionNameState(defaultName);
      roomStateRef.current.roomCode = validCode;
      roomStateRef.current.sessionName = defaultName;
      snapshotReceivedRef.current = false;
      subscribedRef.current = false;
      initialPresenceCheckedRef.current = false;
      pendingResumeRef.current = null;
      setPendingResumeSession(null);
      lamportRef.current = 0;
      watermarksRef.current = {
        playback: { v: 0, from: '' },
        queue: { v: 0, from: '' },
        env: { v: 0, from: '' },
        threat: { v: 0, from: '' },
        lock: { v: 0, from: '' },
      };

      const clockHandle = startRoomClockSync();
      clockStopRef.current = clockHandle.stop;
      await clockHandle.initialSync;

      const supabase = await getSupabase();
      if (!supabase) {
        clockHandle.stop();
        clockStopRef.current = null;
        setStatus('error');
        setErrorMessage(ROOMS_OFFLINE_LABEL);
        setRoomCode(null);
        return false;
      }

      const myPeerId = roomStateRef.current.peerId || crypto.randomUUID();
      const myCallsign = sanitizeCallsign(roomStateRef.current.callsign);
      const myColor = colorForPeer(myPeerId);
      const myJoinedAt = Math.round(roomNow());

      roomStateRef.current.peerId = myPeerId;
      roomStateRef.current.joinedAt = myJoinedAt;
      roomStateRef.current.color = myColor;

      const ch = supabase.channel(`moss-room:${validCode}`, {
        config: {
          broadcast: { self: false },
          presence: { key: myPeerId },
        },
      });
      channelRef.current = ch;

      const triggerRequestStateLoop = () => {
        if (reqStateTimerRef.current || snapshotReceivedRef.current) return;
        let attempts = 0;
        const sendReq = () => {
          if (!roomStateRef.current.inRoom || snapshotReceivedRef.current) return;
          attempts += 1;
          sendBroadcast('request_state', { from: myPeerId });
          if (attempts >= REQUEST_STATE_MAX_RETRIES && reqStateTimerRef.current) {
            clearInterval(reqStateTimerRef.current);
            reqStateTimerRef.current = null;
          }
        };
        sendReq();
        reqStateTimerRef.current = setInterval(sendReq, REQUEST_STATE_INTERVAL_MS);
      };

      const syncPresenceState = () => {
        const rawState = ch.presenceState<Record<string, unknown>>();
        const list: RoomPeer[] = [];
        for (const [key, metas] of Object.entries(rawState)) {
          if (!Array.isArray(metas) || metas.length === 0) continue;
          const m = metas[0];
          const pId = sanitizeString(m.peerId, 64) || sanitizeString(key, 64);
          if (!pId) continue;
          list.push({
            peerId: pId,
            callsign: sanitizeCallsign(m.callsign),
            joinedAt: clamp(m.joinedAt, 0, Number.MAX_SAFE_INTEGER, myJoinedAt),
            color: sanitizeString(m.color, 16) || colorForPeer(pId),
          });
        }

        // Deterministic sort: lowest (joinedAt, peerId) wins host
        list.sort((a, b) => {
          if (a.joinedAt !== b.joinedAt) return a.joinedAt - b.joinedAt;
          return a.peerId < b.peerId ? -1 : a.peerId > b.peerId ? 1 : 0;
        });

        // Enforce MAX_PEERS = 6 cleanly
        if (list.length > MAX_PEERS) {
          const myRank = list.findIndex((p) => p.peerId === myPeerId);
          if (myRank >= MAX_PEERS) {
            void leaveRoom().then(() => {
              setStatus('error');
              setErrorMessage('ROOM FULL');
              showRoomToast('ROOM FULL // MAX 6 LISTENERS', 4000);
            });
            return;
          }
        }

        setPeers(list);
        roomStateRef.current.peers = list;
        const nextHost = electHost(list);
        roomStateRef.current.hostPeerId = nextHost;
        roomStateRef.current.isHost = Boolean(nextHost && nextHost === myPeerId);

        // Prune departed cursors and sync reports from refs/state cleanly
        const activeIds = new Set(list.map((p) => p.peerId));
        remotePeersRef.current.forEach((_, k) => {
          if (!activeIds.has(k)) {
            remotePeersRef.current.delete(k);
          }
        });
        setPeerSyncReports((prev) => {
          let dirty = false;
          for (const key of Object.keys(prev)) {
            if (!activeIds.has(key)) {
              dirty = true;
              break;
            }
          }
          if (!dirty) return prev;
          const next: Record<string, PeerSyncReport> = {};
          for (const [key, val] of Object.entries(prev)) {
            if (activeIds.has(key)) next[key] = val;
          }
          return next;
        });

        // Phase 8 Resume Check on first presence sync once subscribed
        if (subscribedRef.current && !initialPresenceCheckedRef.current) {
          initialPresenceCheckedRef.current = true;
          const otherPeers = list.filter((p) => p.peerId !== myPeerId);
          if (otherPeers.length > 0) {
            triggerRequestStateLoop();
          } else {
            snapshotReceivedRef.current = true;
            pushCurrentSyncStatus();
            // Room is empty -> check Supabase for a saved session instead of waiting out request_state retries
            void getSession(validCode).then((res) => {
              if (
                channelRef.current !== ch ||
                roomStateRef.current.roomCode !== validCode
              ) {
                return;
              }
              if (res.ok && res.session) {
                pendingResumeRef.current = res.session;
                setPendingResumeSession(res.session);
              } else if (!res.ok && res.errorCode !== 'OFFLINE' && res.errorCode !== 'INVALID') {
                showRoomToast(res.message, 2500);
              }
            });
          }
        } else {
          pushCurrentSyncStatus();
        }
      };

      ch.on('presence', { event: 'sync' }, syncPresenceState);
      ch.on('presence', { event: 'join' }, syncPresenceState);
      ch.on('presence', { event: 'leave' }, syncPresenceState);

      for (const evt of KNOWN_EVENTS) {
        ch.on('broadcast', { event: evt }, (msg) => {
          handleIncomingBroadcast(validCode, evt, msg.payload);
        });
      }

      ch.subscribe((subStatus) => {
        if (channelRef.current !== ch) return;
        channelStateRef.current = subStatus;

        if (subStatus === 'SUBSCRIBED') {
          const isReconnect = hasSubscribedOnceRef.current;
          hasSubscribedOnceRef.current = true;
          subscribedRef.current = true;
          statusRef.current = 'connected';
          setStatus('connected');
          roomStateRef.current.inRoom = true;
          updateUrlRoomParam(validCode);
          setRecentRooms(upsertRecentRoom(validCode, roomStateRef.current.sessionName || defaultName));

          // Re-track presence cleanly (both initial join & reconnect)
          void ch.track({
            peerId: myPeerId,
            callsign: roomStateRef.current.callsign || myCallsign,
            joinedAt: myJoinedAt,
            color: myColor,
          });

          if (isReconnect) {
            emitRateLimitedSignalToast('restored');
            void syncRoomClock().then(() => {
              pushCurrentSyncStatus();
            });
            if (roomStateRef.current.peers.length > 1 && !roomStateRef.current.isHost) {
              sendBroadcast('request_state', { from: myPeerId });
            }
          }
          pushCurrentSyncStatus();
        } else if (
          subStatus === 'CHANNEL_ERROR' ||
          subStatus === 'TIMED_OUT' ||
          subStatus === 'CLOSED'
        ) {
          emitRateLimitedSignalToast('lost');
          pushCurrentSyncStatus();
        }
      });

      return true;
    },
    [
      leaveRoom,
      handleIncomingBroadcast,
      sendBroadcast,
      showRoomToast,
      pushCurrentSyncStatus,
      emitRateLimitedSignalToast,
    ]
  );

  const createRoom = useCallback(async (): Promise<string | null> => {
    const code = generateRoomCode();
    const ok = await joinRoom(code);
    return ok ? code : null;
  }, [joinRoom]);

  const setCallsign = useCallback((rawNext: string) => {
    const clean = sanitizeCallsign(rawNext);
    setCallsignState(clean);
    roomStateRef.current.callsign = clean;
    try {
      localStorage.setItem(STORAGE_CALLSIGN_KEY, clean);
    } catch {}

    const ch = channelRef.current;
    if (ch && roomStateRef.current.inRoom) {
      void ch.track({
        peerId: roomStateRef.current.peerId,
        callsign: clean,
        joinedAt: roomStateRef.current.joinedAt,
        color: roomStateRef.current.color,
      });
    }
  }, []);

  const toggleHostLock = useCallback(() => {
    const rs = roomStateRef.current;
    if (!rs.inRoom || !rs.isHost) return;
    const next = !rs.hostLocked;
    setHostLocked(next);
    rs.hostLocked = next;
    const v = nextLamportV();
    sendBroadcast('host_lock', { v, from: rs.peerId, hostLocked: next });
    const msg = next ? 'HOST LOCKED ROOM CONTROLS' : 'HOST UNLOCKED ROOM CONTROLS';
    recordActivity(msg);
    showRoomToast(msg, 2500);
    scheduleSessionAutosave();
  }, [nextLamportV, sendBroadcast, recordActivity, showRoomToast, scheduleSessionAutosave]);

  const setSessionName = useCallback(
    (rawNext: string) => {
      const rs = roomStateRef.current;
      if (!rs.inRoom || !rs.roomCode || !rs.isHost) return;
      const clean = sanitizeSessionName(rawNext, rs.roomCode);
      setSessionNameState(clean);
      roomStateRef.current.sessionName = clean;
      setRecentRooms(upsertRecentRoom(rs.roomCode, clean));
      scheduleSessionAutosave();
    },
    [scheduleSessionAutosave]
  );

  const removeRecentRoomEntry = useCallback((code: string) => {
    setRecentRooms(removeRecentRoom(code));
  }, []);

  const resumeSavedSession = useCallback(async () => {
    const session = pendingResumeRef.current;
    const rs = roomStateRef.current;
    if (!session || !rs.inRoom || !rs.roomCode) return;

    pendingResumeRef.current = null;
    setPendingResumeSession(null);
    setIsResolvingResume(true);

    try {
      sessionRevRef.current = session.rev;
      setSessionRev(session.rev);
      sessionExpiresAtRef.current = session.expiresAt;
      setSessionExpiresAt(session.expiresAt);
      setSessionNameState(session.name);
      roomStateRef.current.sessionName = session.name;
      setRecentRooms(upsertRecentRoom(rs.roomCode, session.name));

      const { valid, expiredCount } = await verifyRemoteQueueUrls(session.payload.queue);
      if (expiredCount > 0) {
        const msg = `${expiredCount} TAPE${expiredCount > 1 ? 'S' : ''} EXPIRED // REMOVED`;
        recordActivity(msg);
        showRoomToast(msg, 3000);
      }

      const remoteTracks: Track[] = valid
        .filter((item) => Boolean(item.remoteUrl))
        .map((item) => ({
          id: item.trackId,
          title: item.title,
          artist: item.artist,
          album: item.album,
          durationSec: item.durationSec,
          duration: item.durationSec > 0 ? formatDuration(item.durationSec) : '--:--',
          mimeType: 'audio/mpeg',
          fileSize: item.sizeBytes ?? 0,
          addedAt: item.addedAt,
          isBuiltIn: false,
          sourceKind: 'room',
          formatBadge: detectFormatBadge(item.remoteUrl || item.title, false),
          remoteUrl: item.remoteUrl,
          storagePath: item.storagePath,
          uploadedBy: item.uploadedBy,
          isRoomTrack: true,
        }));

      playerRef.current.applyRemoteRoomTracks(remoteTracks);

      const { env: savedEnv, playback: savedPlayback } = session.payload;
      playerRef.current.applyRemoteDspEq({
        dspMode: savedEnv.dspMode,
        eq: savedEnv.eq,
      });
      playerRef.current.applyRemoteSignalShield(savedEnv.signalShield);
      envRef.current.applyRemoteEnvironment({
        levels: savedEnv.ambientMix.levels,
        isMuted: savedEnv.ambientMix.isMuted,
        emergencyLampOn: savedEnv.emergencyLampOn,
      });

      const validIds = new Set(valid.map((vItem) => vItem.trackId));
      const chosenId = validIds.has(savedPlayback.currentTrackId)
        ? savedPlayback.currentTrackId
        : valid[0]?.trackId || playerRef.current.tracks[0]?.id || '';
      const chosenPos =
        chosenId === savedPlayback.currentTrackId ? savedPlayback.positionSec : 0;

      if (chosenId) {
        await applyValidatedPlaybackAnchor({
          trackId: chosenId,
          isPlaying: false,
          anchorPositionSec: chosenPos,
          anchorEpochMs: roomNow(),
          speed: savedPlayback.speed,
          shuffle: savedPlayback.shuffle,
          repeatMode: savedPlayback.repeatMode,
        });
      }

      recordActivity(`RESUMED // ${session.name}`);
      if (expiredCount > 0) {
        scheduleSessionAutosave();
      }
    } finally {
      setIsResolvingResume(false);
    }
  }, [applyValidatedPlaybackAnchor, recordActivity, scheduleSessionAutosave, showRoomToast]);

  const startFreshSession = useCallback(async () => {
    const pending = pendingResumeRef.current;
    const rs = roomStateRef.current;
    if (!rs.inRoom || !rs.roomCode) return;

    pendingResumeRef.current = null;
    setPendingResumeSession(null);

    if (pending) {
      sessionRevRef.current = pending.rev;
      setSessionRev(pending.rev);
    }
    const freshName = `SESSION ${rs.roomCode}`;
    setSessionNameState(freshName);
    roomStateRef.current.sessionName = freshName;
    sessionExpiresAtRef.current = null;
    setSessionExpiresAt(null);
    recordActivity(`STARTED FRESH // ${rs.roomCode}`);
    await performSessionSave(false);
  }, [performSessionSave, recordActivity]);

  const forgetSavedSession = useCallback(async () => {
    const rs = roomStateRef.current;
    if (!rs.inRoom || !rs.roomCode || !rs.isHost) return;
    if (sessionSaveTimerRef.current) {
      clearTimeout(sessionSaveTimerRef.current);
      sessionSaveTimerRef.current = null;
    }
    sessionSaveDirtyRef.current = false;
    const res = await deleteSession(rs.roomCode);
    await deleteMyRoomTracks(rs.roomCode);
    if (res.ok) {
      sessionRevRef.current = 0;
      sessionExpiresAtRef.current = null;
      setSessionRev(0);
      setSessionExpiresAt(null);
      recordActivity('FORGOT SAVED SESSION');
      showRoomToast('SESSION FORGOTTEN', 2400);
    } else {
      showRoomToast(res.message, 2500);
    }
  }, [recordActivity, showRoomToast]);

  const clearRoomError = useCallback(() => {
    setErrorMessage(null);
    setStatus((prev) => (prev === 'error' ? 'idle' : prev));
  }, []);

  const uploadRoomAudioFiles = useCallback(
    async (fileList: FileList | File[]): Promise<{ added: number; errors: number }> => {
      const rs = roomStateRef.current;
      if (!rs.inRoom || !rs.roomCode) {
        return { added: 0, errors: 0 };
      }
      if (rs.hostLocked && !rs.isHost) {
        showRoomToast('HOST LOCKED ROOM CONTROLS', 2400);
        return { added: 0, errors: 1 };
      }

      const files = Array.from(fileList);
      if (files.length === 0) return { added: 0, errors: 0 };

      let added = 0;
      let errors = 0;
      setIsUploadingRoomTrack(true);
      setUploadProgressPct(0);

      for (let i = 0; i < files.length; i += 1) {
        const file = files[i];
        if (!roomStateRef.current.inRoom || !roomStateRef.current.roomCode) {
          errors += 1;
          break;
        }

        const currentQueue = buildSavedQueueFromTracks(playerRef.current.tracks);
        const currentBytes = currentQueue.reduce((acc, item) => acc + (item.sizeBytes || 0), 0);
        if (
          currentQueue.length >= MAX_SESSION_TRACKS ||
          currentBytes + file.size > MAX_SESSION_BYTES
        ) {
          showRoomToast('ROOM TAPE FULL', 2500);
          errors += 1;
          continue;
        }

        setUploadStatusText(`UPLOADING TO ROOM TAPE... (${i + 1}/${files.length})`);
        try {
          const [meta, durationSec, uploaded] = await Promise.all([
            parseAudioMetadata(file).catch(() => null),
            probeAudioDuration(file),
            uploadRoomTrack(roomStateRef.current.roomCode, file, (pct) => {
              const overall = Math.round(((i + pct / 100) / files.length) * 100);
              setUploadProgressPct(overall);
            }),
          ]);

          if (uploaded.shouldShowNotice) {
            showRoomToast(ROOM_COPYRIGHT_NOTICE, 2500);
          }

          const title =
            meta?.title ||
            file.name
              .replace(/\.[^.]+$/, '')
              .replace(/[-_]+/g, ' ')
              .trim() ||
            'Shared Tape';
          const track: Track = {
            id: uploaded.trackId,
            title,
            artist: meta?.artist || rs.callsign || 'RUNNER',
            album: meta?.album,
            durationSec,
            duration: durationSec > 0 ? formatDuration(durationSec) : '--:--',
            mimeType: file.type || 'audio/mpeg',
            fileSize: file.size,
            addedAt: Date.now(),
            isBuiltIn: false,
            sourceKind: 'room',
            formatBadge: detectFormatBadge(file.name, false),
            remoteUrl: uploaded.publicUrl,
            storagePath: uploaded.storagePath,
            uploadedBy: rs.callsign || 'RUNNER',
            isRoomTrack: true,
          };

          playerRef.current.addRoomTrack(track);
          recordActivity(`SHARED // ${track.title.slice(0, 22)}`);
          added += 1;
        } catch (err) {
          errors += 1;
          const msg = err instanceof Error ? err.message : 'ROOM UPLOAD FAILED';
          showRoomToast(msg.slice(0, 64), 2500);
        }
      }

      setIsUploadingRoomTrack(false);
      setUploadProgressPct(0);
      setUploadStatusText(null);
      return { added, errors };
    },
    [recordActivity, showRoomToast]
  );

  const broadcastThreatEvent = useCallback(
    (level: ThreatLevel) => {
      const rs = roomStateRef.current;
      if (!rs.inRoom || !rs.isHost || playerRef.current.signalShield) return;
      const v = nextLamportV();
      sendBroadcast('threat_event', {
        v,
        from: rs.peerId,
        level,
        startAtRoomMs: roomNow() + 250,
      });
    },
    [nextLamportV, sendBroadcast]
  );

  const registerThreatHandlers = useCallback(
    (handlers: { applyRemoteThreat: (level: ThreatLevel) => void } | null) => {
      threatHandlersRef.current = handlers;
    },
    []
  );

  const resyncNow = useCallback(async () => {
    const rs = roomStateRef.current;
    if (!rs.inRoom) return;

    playerRef.current.unlockAudio();
    pushCurrentSyncStatus();
    await syncRoomClock();

    if (!rs.isHost && rs.peers.length > 1) {
      sendBroadcast('request_state', { from: rs.peerId });
    }

    const p = playerRef.current;
    const anchor = playbackAnchorRef.current;
    if (anchor && anchor.trackId && p.currentTrack?.id === anchor.trackId) {
      const rate =
        p.dspMode === 'hall' && p.hallSlowdown ? anchor.speed * 0.94 : anchor.speed;
      const expected = anchor.isPlaying
        ? anchor.anchorPositionSec + Math.max(0, (roomNow() - anchor.anchorEpochMs) / 1000) * rate
        : anchor.anchorPositionSec;
      p.seekSilent(expected);
      p.setPlaybackRate(rate);
      lastDriftMedianRef.current = 0;
      driftSamplesRef.current = [0];
      if (anchor.isPlaying && !p.isPlaying) {
        const ok = await p.playAsync();
        if (!ok) {
          tapToSyncRef.current = true;
          setTapToSyncPending(true);
        } else {
          tapToSyncRef.current = false;
          setTapToSyncPending(false);
        }
      }
    }

    pushCurrentSyncStatus();
  }, [pushCurrentSyncStatus, sendBroadcast]);

  // Clean up timers & channel on unmount (preserve Storage objects for saved room sessions)
  useEffect(() => {
    const queueTimers = queueToastTimersRef.current;
    return () => {
      if (reqStateTimerRef.current) clearInterval(reqStateTimerRef.current);
      if (fallbackSnapshotTimerRef.current) clearTimeout(fallbackSnapshotTimerRef.current);
      if (envTrailTimerRef.current) clearTimeout(envTrailTimerRef.current);
      if (sessionSaveTimerRef.current) clearTimeout(sessionSaveTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      queueTimers.forEach((timer) => clearTimeout(timer));
      queueTimers.clear();
      if (gestureRetryCleanupRef.current) gestureRetryCleanupRef.current();
      clockStopRef.current?.();
      const ch = channelRef.current;
      channelRef.current = null;
      if (ch) {
        void getSupabase().then((sb) => sb?.removeChannel(ch));
      }
    };
  }, []);

  return (
    <RoomContext.Provider
      value={{
        isConfigured: isSupabaseConfigured,
        offlineLabel: ROOMS_OFFLINE_LABEL,
        inRoom,
        roomCode,
        status,
        errorMessage,
        peerId,
        callsign,
        setCallsign,
        peers,
        hostPeerId,
        isHost,
        hostLocked,
        isGuestLocked,
        toggleHostLock,
        sessionName,
        setSessionName,
        sessionRev,
        sessionExpiresAt,
        pendingResumeSession,
        isResolvingResume,
        recentRooms,
        removeRecentRoomEntry,
        resumeSavedSession,
        startFreshSession,
        forgetSavedSession,
        roomToast,
        roomToasts,
        activityLog,
        tapToSyncPending,
        isUploadingRoomTrack,
        uploadProgressPct,
        uploadStatusText,
        remotePeersRef,
        createRoom,
        joinRoom,
        leaveRoom,
        clearRoomError,
        uploadRoomAudioFiles,
        markControlDragging,
        broadcastThreatEvent,
        registerThreatHandlers,
        emitActivityPing,
        peerSyncReports,
        resyncNow,
      }}
    >
      {children}
    </RoomContext.Provider>
  );
}

export function useRoom() {
  const ctx = useContext(RoomContext);
  if (!ctx) {
    throw new Error('useRoom must be used within a RoomProvider');
  }
  return ctx;
}
