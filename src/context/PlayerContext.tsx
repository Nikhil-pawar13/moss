'use client';

import React, {
  createContext,
  useContext,
  useState,
  useCallback,
  useEffect,
  useRef,
  useMemo,
} from 'react';
import {
  RADIO_DSP_MODES,
  detectFormatBadge,
  formatDuration,
  parseDurationInput,
  type ManifestEntry,
  type RadioDspMeta,
  type RadioDspMode,
  type Track,
} from '@/data/tracks';
import {
  deleteSavedTrack,
  getAllSavedTracks,
  saveAudioFile,
  type SavedTrackRecord,
} from '@/lib/audioStorage';
import { getDemoTapes, getOvergrownTape } from '@/lib/demoTapes';
import {
  useAudioEngine,
  type AudioEnergy,
  type EqSettings,
} from '@/hooks/useAudioEngine';

export type RepeatMode = 'off' | 'all' | 'one';
export type TapeFilter = 'all' | 'local' | 'demo';

const SPEEDS = [0.75, 1, 1.25, 1.5] as const;

const STORAGE_KEYS = {
  currentTrackId: 'moss_current_track_id',
  volume: 'moss_volume',
  isMuted: 'moss_is_muted',
  speed: 'moss_speed',
  shuffle: 'moss_shuffle',
  repeatMode: 'moss_repeat_mode',
  signalShield: 'moss_signal_shield',
  dspMode: 'moss_dsp_mode',
  hallSlowdown: 'moss_hall_slowdown',
  eq: 'moss_eq_settings',
  overgrownUnlocked: 'moss_overgrown_unlocked',
} as const;

const DEFAULT_EQ: EqSettings = { low: 0, mid: 0, high: 0 };

function sanitizeManifestPath(file: string): string {
  const clean = file.replace(/^\/+/, '').replace(/^tapes\//, '');
  return `/tapes/${clean}`;
}

function manifestToTrack(entry: ManifestEntry, idx: number): Track {
  const durationSec = parseDurationInput(entry.duration);
  const streamUrl = sanitizeManifestPath(entry.file);
  const coverUrl = entry.cover ? sanitizeManifestPath(entry.cover) : undefined;
  return {
    id: entry.id || `archive-${idx + 1}`,
    title: entry.title || `Archive Tape ${idx + 1}`,
    artist: entry.artist || 'QZ-07 ARCHIVE',
    album: entry.album,
    durationSec,
    duration: durationSec > 0 ? formatDuration(durationSec) : '--:--',
    mimeType: 'audio/mpeg',
    fileSize: 0,
    addedAt: idx + 1,
    isBuiltIn: true,
    sourceKind: 'archive',
    formatBadge: detectFormatBadge(entry.file, false),
    streamUrl,
    coverUrl,
  };
}

export type RoomDspEqKey = 'dspMode' | 'hallSlowdown' | 'eqLow' | 'eqMid' | 'eqHigh';

export type RoomPlayerAction =
  | {
      kind: 'playback';
      trackId: string;
      isPlaying: boolean;
      anchorPositionSec: number;
      speed: number;
      shuffle: boolean;
      repeatMode: RepeatMode;
    }
  | {
      kind: 'dsp_eq';
      dspMode: RadioDspMode;
      hallSlowdown: boolean;
      eq: EqSettings;
      changedKeys: RoomDspEqKey[];
    }
  | {
      kind: 'signal_shield';
      signalShield: boolean;
    }
  | {
      kind: 'queue_add';
      track: Track;
    }
  | {
      kind: 'queue_remove';
      trackId: string;
      storagePath?: string;
    };

export interface RemotePlaybackApplyArgs {
  trackId: string;
  isPlaying: boolean;
  computeExpectedPos: () => number;
  speed: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  onAutoplayBlocked?: (retrySync: () => Promise<void>) => void;
}

interface PlayerContextValue {
  tracks: Track[];
  roomTracks: Track[];
  filteredTracks: Track[];
  tapeFilter: TapeFilter;
  setTapeFilter: (filter: TapeFilter) => void;
  currentIndex: number;
  currentTrack: Track | null;
  upcomingTrack: Track | null;
  dspMode: RadioDspMode;
  activeDspMeta: RadioDspMeta;
  setDspMode: (mode: RadioDspMode) => void;
  hallSlowdown: boolean;
  toggleHallSlowdown: () => void;
  eq: EqSettings;
  setEqBand: (band: keyof EqSettings, db: number) => void;
  resetEq: () => void;
  isReady: boolean;
  isPlaying: boolean;
  isImporting: boolean;
  importStatus: string | null;
  playbackToast: string | null;
  showPlaybackToast: (message: string | null, durationMs?: number) => void;
  overgrownUnlocked: boolean;
  overgrownToast: string | null;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  speed: number;
  shuffle: boolean;
  repeatMode: RepeatMode;
  signalShield: boolean;
  isControlsLocked: boolean;
  setHostControlsLocked: (locked: boolean) => void;
  analyserNode: AnalyserNode | null;
  whenReady: () => Promise<void>;
  getCurrentTime: () => number;
  seekSilent: (seconds: number) => void;
  setPlaybackRate: (rate: number) => void;
  isBuffering: () => boolean;
  playAsync: () => Promise<boolean>;
  unlockAudio: () => void;
  getFrequencyData: (target?: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> | null;
  getWaveformData: (target?: Uint8Array<ArrayBuffer>) => Uint8Array<ArrayBuffer> | null;
  getAudioEnergy: () => AudioEnergy;
  play: () => void;
  pause: () => void;
  togglePlayPause: () => void;
  playTrack: (index: number) => void;
  nextTrack: () => void;
  prevTrack: () => void;
  skipBack: () => void;
  skipForward: () => void;
  seekTo: (seconds: number) => void;
  setVolume: (vol: number) => void;
  toggleMute: () => void;
  cycleSpeed: () => void;
  toggleShuffle: () => void;
  cycleRepeatMode: () => void;
  toggleSignalShield: () => void;
  importAudioFiles: (files: FileList | File[]) => Promise<{ added: number; errors: number }>;
  removeSavedTrack: (id: string) => Promise<void>;
  addRoomTrack: (track: Track, selectAndPlay?: boolean) => void;
  removeRoomTrack: (trackId: string) => void;
  unlockOvergrownReel: () => void;
  setSuppressAutoAdvance: (suppress: boolean) => void;
  registerRoomPlayerListener: (cb: ((action: RoomPlayerAction) => void) | null) => void;
  applyRemoteRoomTracks: (nextRoomTracks: Track[]) => void;
  applyRemoteQueueChange: (action: 'add' | 'remove', track?: Track, trackId?: string) => void;
  applyRemotePlayback: (args: RemotePlaybackApplyArgs) => Promise<void>;
  applyRemoteDspEq: (patch: {
    dspMode?: RadioDspMode;
    hallSlowdown?: boolean;
    eq?: EqSettings;
  }) => void;
  applyRemoteSignalShield: (shield: boolean) => void;
}

const PlayerContext = createContext<PlayerContextValue | null>(null);

export function PlayerProvider({ children }: { children: React.ReactNode }) {
  const [builtInTapes, setBuiltInTapes] = useState<Track[]>([]);
  const [savedTracks, setSavedTracks] = useState<Track[]>([]);
  const [roomTracks, setRoomTracks] = useState<Track[]>([]);
  const [overgrownUnlocked, setOvergrownUnlocked] = useState(false);
  const [overgrownToast, setOvergrownToast] = useState<string | null>(null);
  const [playbackToast, setPlaybackToast] = useState<string | null>(null);
  const [tapeFilter, setTapeFilter] = useState<TapeFilter>('all');
  const [currentIndex, setCurrentIndex] = useState(0);
  const [dspMode, setDspModeState] = useState<RadioDspMode>('direct');
  const [hallSlowdown, setHallSlowdown] = useState(true);
  const [eq, setEq] = useState<EqSettings>(DEFAULT_EQ);
  const [volume, setVolumeState] = useState(80);
  const [isMuted, setIsMuted] = useState(false);
  const [speed, setSpeedState] = useState<number>(1);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [signalShield, setSignalShield] = useState(false);
  const [isControlsLocked, setIsControlsLocked] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const [hydrated, setHydrated] = useState(false);

  const historyRef = useRef<number[]>([]);
  const loadedTrackIdRef = useRef<string | null>(null);
  const shouldAutoplayNextRef = useRef(false);
  const pendingSelectTrackIdRef = useRef<string | null>(null);
  const coverUrlMapRef = useRef<Map<string, string>>(new Map());
  const overgrownTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const playbackToastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const consecutiveErrorSkipsRef = useRef(0);
  const remotePlaySeqRef = useRef(0);

  // Second-layer re-entrancy guard only; not sufficient alone because React state and
  // Web Audio callbacks resolve asynchronously. Primary anti-loop emits strictly from user actions.
  const isApplyingRemoteRef = useRef(false);
  const hostControlsLockedRef = useRef(false);
  const suppressAutoAdvanceRef = useRef(false);
  const roomActionListenerRef = useRef<((action: RoomPlayerAction) => void) | null>(null);

  const getOrCreateCoverUrl = useCallback((id: string, coverBlob?: Blob): string | undefined => {
    if (!coverBlob) return undefined;
    const existing = coverUrlMapRef.current.get(id);
    if (existing) return existing;
    const url = URL.createObjectURL(coverBlob);
    coverUrlMapRef.current.set(id, url);
    return url;
  }, []);

  const revokeCoverUrl = useCallback((id: string) => {
    const existing = coverUrlMapRef.current.get(id);
    if (existing) {
      URL.revokeObjectURL(existing);
      coverUrlMapRef.current.delete(id);
    }
  }, []);

  const recordToTrack = useCallback(
    (rec: SavedTrackRecord): Track => {
      const coverUrl = getOrCreateCoverUrl(rec.id, rec.coverBlob);
      return {
        id: rec.id,
        title: rec.title,
        artist: rec.artist,
        album: rec.album,
        durationSec: rec.duration,
        duration: formatDuration(rec.duration),
        mimeType: rec.mimeType,
        fileSize: rec.fileSize,
        addedAt: rec.addedAt,
        isBuiltIn: false,
        sourceKind: 'local',
        formatBadge: detectFormatBadge(rec.mimeType || rec.title, false),
        blob: rec.blob,
        coverBlob: rec.coverBlob,
        coverUrl,
      };
    },
    [getOrCreateCoverUrl]
  );

  // Revoke all cover object URLs on unmount
  useEffect(() => {
    const mapRef = coverUrlMapRef.current;
    return () => {
      mapRef.forEach((url) => URL.revokeObjectURL(url));
      mapRef.clear();
      if (overgrownTimerRef.current) clearTimeout(overgrownTimerRef.current);
      if (playbackToastTimerRef.current) clearTimeout(playbackToastTimerRef.current);
    };
  }, []);

  const showPlaybackToast = useCallback((message: string | null, durationMs = 3600) => {
    if (playbackToastTimerRef.current) {
      clearTimeout(playbackToastTimerRef.current);
      playbackToastTimerRef.current = null;
    }
    setPlaybackToast(message);
    if (message && durationMs > 0) {
      playbackToastTimerRef.current = setTimeout(() => {
        setPlaybackToast(null);
        playbackToastTimerRef.current = null;
      }, durationMs);
    }
  }, []);

  const tracks = useMemo(() => {
    const list = [...builtInTapes];
    if (overgrownUnlocked) {
      list.push(getOvergrownTape());
    }
    return [...list, ...savedTracks, ...roomTracks];
  }, [builtInTapes, overgrownUnlocked, savedTracks, roomTracks]);

  const filteredTracks = useMemo(() => {
    if (tapeFilter === 'local') return tracks.filter((t) => !t.isBuiltIn);
    if (tapeFilter === 'demo') return tracks.filter((t) => t.isBuiltIn);
    return tracks;
  }, [tracks, tapeFilter]);

  const activeDspMeta = useMemo(
    () => RADIO_DSP_MODES.find((m) => m.id === dspMode) || RADIO_DSP_MODES[0],
    [dspMode]
  );

  const effectivePlaybackRate = useMemo(() => {
    if (dspMode === 'hall' && hallSlowdown) {
      return speed * 0.94;
    }
    return speed;
  }, [dspMode, hallSlowdown, speed]);

  // Hydrate preferences, /tapes/manifest.json (fallback to demoTapes), and IndexedDB tracks
  useEffect(() => {
    let active = true;

    let savedTrackId: string | null = null;
    let initialOvergrown = false;
    let nextVol: number | null = null;
    let nextMuted: boolean | null = null;
    let nextSpeed: number | null = null;
    let nextShuffle: boolean | null = null;
    let nextRepeat: RepeatMode | null = null;
    let nextShield: boolean | null = null;
    let nextDsp: RadioDspMode | null = null;
    let nextHallSlow: boolean | null = null;
    let nextEq: EqSettings | null = null;

    try {
      savedTrackId = localStorage.getItem(STORAGE_KEYS.currentTrackId);

      const savedVol = Number(localStorage.getItem(STORAGE_KEYS.volume));
      if (localStorage.getItem(STORAGE_KEYS.volume) !== null && !Number.isNaN(savedVol)) {
        nextVol = Math.max(0, Math.min(100, savedVol));
      }

      const savedMuted = localStorage.getItem(STORAGE_KEYS.isMuted);
      if (savedMuted !== null) nextMuted = savedMuted === 'true';

      const savedSpeed = Number(localStorage.getItem(STORAGE_KEYS.speed));
      if ((SPEEDS as readonly number[]).includes(savedSpeed)) {
        nextSpeed = savedSpeed;
      }

      const savedShuffle = localStorage.getItem(STORAGE_KEYS.shuffle);
      if (savedShuffle !== null) nextShuffle = savedShuffle === 'true';

      const savedRepeat = localStorage.getItem(STORAGE_KEYS.repeatMode) as RepeatMode | null;
      if (savedRepeat === 'off' || savedRepeat === 'all' || savedRepeat === 'one') {
        nextRepeat = savedRepeat;
      }

      const savedShield = localStorage.getItem(STORAGE_KEYS.signalShield);
      if (savedShield !== null) nextShield = savedShield === 'true';

      const savedDsp = localStorage.getItem(STORAGE_KEYS.dspMode) as RadioDspMode | null;
      if (savedDsp && RADIO_DSP_MODES.some((m) => m.id === savedDsp)) {
        nextDsp = savedDsp;
      }

      const savedHallSlow = localStorage.getItem(STORAGE_KEYS.hallSlowdown);
      if (savedHallSlow !== null) nextHallSlow = savedHallSlow === 'true';

      const savedEq = localStorage.getItem(STORAGE_KEYS.eq);
      if (savedEq) {
        const parsed = JSON.parse(savedEq);
        if (parsed && typeof parsed === 'object') {
          nextEq = {
            low: Math.max(-12, Math.min(12, Number(parsed.low) || 0)),
            mid: Math.max(-12, Math.min(12, Number(parsed.mid) || 0)),
            high: Math.max(-12, Math.min(12, Number(parsed.high) || 0)),
          };
        }
      }

      if (localStorage.getItem(STORAGE_KEYS.overgrownUnlocked) === 'true') {
        initialOvergrown = true;
      }
    } catch {
      // ignore storage errors
    }

    const loadManifestOrFallback = async (): Promise<Track[]> => {
      try {
        const res = await fetch('/tapes/manifest.json', { cache: 'no-store' });
        if (res.ok) {
          const data = await res.json();
          if (Array.isArray(data) && data.length > 0) {
            const valid = data.filter(
              (item): item is ManifestEntry =>
                Boolean(item && typeof item === 'object' && typeof item.file === 'string' && item.file.trim())
            );
            if (valid.length > 0) {
              return valid.map(manifestToTrack);
            }
          }
        }
      } catch {
        // fallback seamlessly to synthesized loops
      }
      return getDemoTapes();
    };

    Promise.all([loadManifestOrFallback(), getAllSavedTracks()])
      .then(([builtIn, records]) => {
        if (!active) return;
        if (nextVol !== null) setVolumeState(nextVol);
        if (nextMuted !== null) setIsMuted(nextMuted);
        if (nextSpeed !== null) setSpeedState(nextSpeed);
        if (nextShuffle !== null) setShuffle(nextShuffle);
        if (nextRepeat !== null) setRepeatMode(nextRepeat);
        if (nextShield !== null) setSignalShield(nextShield);
        if (nextDsp !== null) setDspModeState(nextDsp);
        if (nextHallSlow !== null) setHallSlowdown(nextHallSlow);
        if (nextEq !== null) setEq(nextEq);
        if (initialOvergrown) setOvergrownUnlocked(true);

        setBuiltInTapes(builtIn);
        const converted = records.map(recordToTrack);
        setSavedTracks(converted);

        const combined = [
          ...builtIn,
          ...(initialOvergrown ? [getOvergrownTape()] : []),
          ...converted,
        ];
        if (savedTrackId) {
          const idx = combined.findIndex((t) => t.id === savedTrackId);
          if (idx !== -1) setCurrentIndex(idx);
        }
      })
      .finally(() => {
        if (active) setHydrated(true);
      });

    return () => {
      active = false;
    };
  }, [recordToTrack]);

  const currentTrack = tracks[currentIndex] || tracks[0] || null;

  const upcomingTrack = useMemo(() => {
    if (tracks.length === 0) return null;
    const nextIdx = (currentIndex + 1) % tracks.length;
    return tracks[nextIdx] || tracks[0];
  }, [tracks, currentIndex]);

  // Persist changes
  useEffect(() => {
    if (!hydrated) return;
    try {
      if (currentTrack?.id) {
        localStorage.setItem(STORAGE_KEYS.currentTrackId, currentTrack.id);
      }
      localStorage.setItem(STORAGE_KEYS.volume, String(volume));
      localStorage.setItem(STORAGE_KEYS.isMuted, String(isMuted));
      localStorage.setItem(STORAGE_KEYS.speed, String(speed));
      localStorage.setItem(STORAGE_KEYS.shuffle, String(shuffle));
      localStorage.setItem(STORAGE_KEYS.repeatMode, repeatMode);
      localStorage.setItem(STORAGE_KEYS.signalShield, String(signalShield));
      localStorage.setItem(STORAGE_KEYS.dspMode, dspMode);
      localStorage.setItem(STORAGE_KEYS.hallSlowdown, String(hallSlowdown));
      localStorage.setItem(STORAGE_KEYS.eq, JSON.stringify(eq));
    } catch {
      // ignore storage errors
    }
  }, [
    hydrated,
    currentTrack?.id,
    volume,
    isMuted,
    speed,
    shuffle,
    repeatMode,
    signalShield,
    dspMode,
    hallSlowdown,
    eq,
  ]);

  const handleEndedRef = useRef<() => void>(() => {});
  const handleErrorRef = useRef<() => void>(() => {});

  const {
    isReady,
    isPlaying,
    currentTime,
    duration: engineDuration,
    analyserNode,
    loadTrackSource,
    whenReady,
    play: enginePlay,
    playAsync,
    unlockAudio,
    pause: enginePause,
    seekTo: engineSeekTo,
    getCurrentTime,
    setPlaybackRate,
    isBuffering,
    getFrequencyData,
    getWaveformData,
    getAudioEnergy,
  } = useAudioEngine({
    dspMode,
    eq,
    volume,
    isMuted,
    playbackRate: effectivePlaybackRate,
    onEnded: () => handleEndedRef.current(),
    onError: () => handleErrorRef.current(),
  });

  const liveStateRef = useRef({
    tracks,
    roomTracks,
    currentIndex,
    currentTrack,
    isPlaying,
    speed,
    shuffle,
    repeatMode,
    dspMode,
    hallSlowdown,
    eq,
    signalShield,
  });

  useEffect(() => {
    liveStateRef.current = {
      tracks,
      roomTracks,
      currentIndex,
      currentTrack,
      isPlaying,
      speed,
      shuffle,
      repeatMode,
      dspMode,
      hallSlowdown,
      eq,
      signalShield,
    };
  }, [
    tracks,
    roomTracks,
    currentIndex,
    currentTrack,
    isPlaying,
    speed,
    shuffle,
    repeatMode,
    dspMode,
    hallSlowdown,
    eq,
    signalShield,
  ]);

  const setSuppressAutoAdvance = useCallback((suppress: boolean) => {
    suppressAutoAdvanceRef.current = suppress;
  }, []);

  const setHostControlsLocked = useCallback((locked: boolean) => {
    hostControlsLockedRef.current = locked;
    setIsControlsLocked(locked);
  }, []);

  const rejectIfHostLocked = useCallback((): boolean => {
    if (hostControlsLockedRef.current && !isApplyingRemoteRef.current) {
      showPlaybackToast('HOST LOCKED', 2200);
      return true;
    }
    return false;
  }, [showPlaybackToast]);

  const registerRoomPlayerListener = useCallback(
    (cb: ((action: RoomPlayerAction) => void) | null) => {
      roomActionListenerRef.current = cb;
    },
    []
  );

  const emitRoomAction = useCallback((action: RoomPlayerAction) => {
    if (isApplyingRemoteRef.current) return;
    roomActionListenerRef.current?.(action);
  }, []);

  const duration = engineDuration > 0 ? engineDuration : currentTrack?.durationSec || 0;

  // Load current track remoteUrl, blob, or streamUrl into <audio> when currentTrack changes
  useEffect(() => {
    if (!isReady) return;
    if (!currentTrack) {
      loadedTrackIdRef.current = null;
      loadTrackSource(null, false);
      return;
    }

    if (loadedTrackIdRef.current === currentTrack.id) return;
    loadedTrackIdRef.current = currentTrack.id;
    const autoplay = shouldAutoplayNextRef.current;
    shouldAutoplayNextRef.current = false;
    loadTrackSource(
      {
        remoteUrl: currentTrack.remoteUrl,
        blob: currentTrack.blob,
        streamUrl: currentTrack.streamUrl,
      },
      autoplay
    );
  }, [isReady, currentTrack, loadTrackSource]);

  const playTrack = useCallback(
    (index: number) => {
      if (rejectIfHostLocked()) return;
      const state = liveStateRef.current;
      if (index < 0 || index >= state.tracks.length) return;
      remotePlaySeqRef.current += 1;
      consecutiveErrorSkipsRef.current = 0;

      if (index !== state.currentIndex) {
        historyRef.current.push(state.currentIndex);
      }
      const target = state.tracks[index];
      if (!target) return;

      if (loadedTrackIdRef.current === target.id) {
        engineSeekTo(0);
        enginePlay();
      } else {
        shouldAutoplayNextRef.current = true;
        setCurrentIndex(index);
      }

      emitRoomAction({
        kind: 'playback',
        trackId: target.id,
        isPlaying: true,
        anchorPositionSec: 0,
        speed: state.speed,
        shuffle: state.shuffle,
        repeatMode: state.repeatMode,
      });
    },
    [engineSeekTo, enginePlay, emitRoomAction, rejectIfHostLocked]
  );

  const activePlaylistIndices = useMemo(() => {
    if (tapeFilter === 'local') {
      const idxs = tracks.map((t, i) => (!t.isBuiltIn ? i : -1)).filter((i) => i !== -1);
      return idxs.length > 0 ? idxs : tracks.map((_, i) => i);
    }
    if (tapeFilter === 'demo') {
      const idxs = tracks.map((t, i) => (t.isBuiltIn ? i : -1)).filter((i) => i !== -1);
      return idxs.length > 0 ? idxs : tracks.map((_, i) => i);
    }
    return tracks.map((_, i) => i);
  }, [tracks, tapeFilter]);

  const nextTrack = useCallback(() => {
    if (activePlaylistIndices.length === 0) return;
    const state = liveStateRef.current;

    if (state.shuffle && activePlaylistIndices.length > 1) {
      const candidates = activePlaylistIndices.filter((i) => i !== state.currentIndex);
      const nextIdx =
        candidates[Math.floor(Math.random() * candidates.length)] ?? activePlaylistIndices[0];
      playTrack(nextIdx);
      return;
    }

    const pos = activePlaylistIndices.indexOf(state.currentIndex);
    if (pos === -1) {
      playTrack(activePlaylistIndices[0]);
      return;
    }

    if (pos + 1 < activePlaylistIndices.length) {
      playTrack(activePlaylistIndices[pos + 1]);
    } else if (state.repeatMode === 'all') {
      playTrack(activePlaylistIndices[0]);
    } else {
      enginePause();
      if (state.currentTrack) {
        emitRoomAction({
          kind: 'playback',
          trackId: state.currentTrack.id,
          isPlaying: false,
          anchorPositionSec: getCurrentTime(),
          speed: state.speed,
          shuffle: state.shuffle,
          repeatMode: state.repeatMode,
        });
      }
    }
  }, [activePlaylistIndices, playTrack, enginePause, emitRoomAction, getCurrentTime]);

  const prevTrack = useCallback(() => {
    if (activePlaylistIndices.length === 0) return;
    const state = liveStateRef.current;
    if (state.shuffle && historyRef.current.length > 0) {
      const prevIdx = historyRef.current.pop()!;
      if (prevIdx >= 0 && prevIdx < state.tracks.length) {
        playTrack(prevIdx);
        return;
      }
    }
    const pos = activePlaylistIndices.indexOf(state.currentIndex);
    const prevPos = pos <= 0 ? activePlaylistIndices.length - 1 : pos - 1;
    playTrack(activePlaylistIndices[prevPos]);
  }, [activePlaylistIndices, playTrack]);

  useEffect(() => {
    handleEndedRef.current = () => {
      // In a room, non-host listeners let the host trigger track advance so peers never race
      if (suppressAutoAdvanceRef.current) {
        enginePause();
        return;
      }
      const state = liveStateRef.current;
      if (state.repeatMode === 'one') {
        engineSeekTo(0);
        enginePlay();
        if (state.currentTrack) {
          emitRoomAction({
            kind: 'playback',
            trackId: state.currentTrack.id,
            isPlaying: true,
            anchorPositionSec: 0,
            speed: state.speed,
            shuffle: state.shuffle,
            repeatMode: state.repeatMode,
          });
        }
        return;
      }
      nextTrack();
    };

    handleErrorRef.current = () => {
      showPlaybackToast('TAPE UNAVAILABLE', 3600);
      consecutiveErrorSkipsRef.current += 1;
      const total = liveStateRef.current.tracks.length;
      if (total > 1 && consecutiveErrorSkipsRef.current < total) {
        nextTrack();
      } else {
        enginePause();
      }
    };
  }, [enginePause, engineSeekTo, enginePlay, emitRoomAction, nextTrack, showPlaybackToast]);

  const play = useCallback(() => {
    if (rejectIfHostLocked()) return;
    remotePlaySeqRef.current += 1;
    consecutiveErrorSkipsRef.current = 0;
    enginePlay();
    const state = liveStateRef.current;
    if (state.currentTrack) {
      emitRoomAction({
        kind: 'playback',
        trackId: state.currentTrack.id,
        isPlaying: true,
        anchorPositionSec: getCurrentTime(),
        speed: state.speed,
        shuffle: state.shuffle,
        repeatMode: state.repeatMode,
      });
    }
  }, [rejectIfHostLocked, enginePlay, emitRoomAction, getCurrentTime]);

  const pause = useCallback(() => {
    if (rejectIfHostLocked()) return;
    remotePlaySeqRef.current += 1;
    enginePause();
    const state = liveStateRef.current;
    if (state.currentTrack) {
      emitRoomAction({
        kind: 'playback',
        trackId: state.currentTrack.id,
        isPlaying: false,
        anchorPositionSec: getCurrentTime(),
        speed: state.speed,
        shuffle: state.shuffle,
        repeatMode: state.repeatMode,
      });
    }
  }, [rejectIfHostLocked, enginePause, emitRoomAction, getCurrentTime]);

  const seekTo = useCallback(
    (seconds: number) => {
      if (rejectIfHostLocked()) return;
      remotePlaySeqRef.current += 1;
      engineSeekTo(seconds);
      const state = liveStateRef.current;
      if (state.currentTrack) {
        emitRoomAction({
          kind: 'playback',
          trackId: state.currentTrack.id,
          isPlaying: state.isPlaying,
          anchorPositionSec: Math.max(0, seconds),
          speed: state.speed,
          shuffle: state.shuffle,
          repeatMode: state.repeatMode,
        });
      }
    },
    [rejectIfHostLocked, engineSeekTo, emitRoomAction]
  );

  const togglePlayPause = useCallback(() => {
    if (liveStateRef.current.isPlaying) pause();
    else play();
  }, [play, pause]);

  const skipBack = useCallback(() => {
    seekTo(Math.max(0, getCurrentTime() - 10));
  }, [seekTo, getCurrentTime]);

  const skipForward = useCallback(() => {
    const pos = getCurrentTime();
    seekTo(Math.min(duration || pos + 10, pos + 10));
  }, [seekTo, getCurrentTime, duration]);

  const setVolume = useCallback(
    (vol: number) => {
      const clamped = Math.max(0, Math.min(100, Math.round(vol)));
      setVolumeState(clamped);
      if (clamped > 0 && isMuted) {
        setIsMuted(false);
      }
    },
    [isMuted]
  );

  const toggleMute = useCallback(() => {
    setIsMuted((prev) => !prev);
  }, []);

  const cycleSpeed = useCallback(() => {
    if (rejectIfHostLocked()) return;
    const state = liveStateRef.current;
    const idx = SPEEDS.indexOf(state.speed as (typeof SPEEDS)[number]);
    const nextSpeed = SPEEDS[(idx + 1) % SPEEDS.length];
    state.speed = nextSpeed;
    setSpeedState(nextSpeed);
    if (state.currentTrack) {
      emitRoomAction({
        kind: 'playback',
        trackId: state.currentTrack.id,
        isPlaying: state.isPlaying,
        anchorPositionSec: getCurrentTime(),
        speed: nextSpeed,
        shuffle: state.shuffle,
        repeatMode: state.repeatMode,
      });
    }
  }, [rejectIfHostLocked, emitRoomAction, getCurrentTime]);

  const toggleShuffle = useCallback(() => {
    if (rejectIfHostLocked()) return;
    const state = liveStateRef.current;
    const nextShuffle = !state.shuffle;
    state.shuffle = nextShuffle;
    setShuffle(nextShuffle);
    if (state.currentTrack) {
      emitRoomAction({
        kind: 'playback',
        trackId: state.currentTrack.id,
        isPlaying: state.isPlaying,
        anchorPositionSec: getCurrentTime(),
        speed: state.speed,
        shuffle: nextShuffle,
        repeatMode: state.repeatMode,
      });
    }
  }, [rejectIfHostLocked, emitRoomAction, getCurrentTime]);

  const cycleRepeatMode = useCallback(() => {
    if (rejectIfHostLocked()) return;
    const state = liveStateRef.current;
    const nextRepeat: RepeatMode =
      state.repeatMode === 'off' ? 'all' : state.repeatMode === 'all' ? 'one' : 'off';
    state.repeatMode = nextRepeat;
    setRepeatMode(nextRepeat);
    if (state.currentTrack) {
      emitRoomAction({
        kind: 'playback',
        trackId: state.currentTrack.id,
        isPlaying: state.isPlaying,
        anchorPositionSec: getCurrentTime(),
        speed: state.speed,
        shuffle: state.shuffle,
        repeatMode: nextRepeat,
      });
    }
  }, [rejectIfHostLocked, emitRoomAction, getCurrentTime]);

  const toggleSignalShield = useCallback(() => {
    if (rejectIfHostLocked()) return;
    const state = liveStateRef.current;
    const nextShield = !state.signalShield;
    state.signalShield = nextShield;
    setSignalShield(nextShield);
    emitRoomAction({ kind: 'signal_shield', signalShield: nextShield });
  }, [rejectIfHostLocked, emitRoomAction]);

  const setDspMode = useCallback(
    (mode: RadioDspMode) => {
      if (rejectIfHostLocked()) return;
      const state = liveStateRef.current;
      state.dspMode = mode;
      setDspModeState(mode);
      emitRoomAction({
        kind: 'dsp_eq',
        dspMode: mode,
        hallSlowdown: state.hallSlowdown,
        eq: state.eq,
        changedKeys: ['dspMode'],
      });
    },
    [rejectIfHostLocked, emitRoomAction]
  );

  const toggleHallSlowdown = useCallback(() => {
    if (rejectIfHostLocked()) return;
    const state = liveStateRef.current;
    const nextSlow = !state.hallSlowdown;
    state.hallSlowdown = nextSlow;
    setHallSlowdown(nextSlow);
    emitRoomAction({
      kind: 'dsp_eq',
      dspMode: state.dspMode,
      hallSlowdown: nextSlow,
      eq: state.eq,
      changedKeys: ['hallSlowdown'],
    });
  }, [rejectIfHostLocked, emitRoomAction]);

  const setEqBand = useCallback(
    (band: keyof EqSettings, db: number) => {
      if (rejectIfHostLocked()) return;
      const state = liveStateRef.current;
      const clamped = Math.max(-12, Math.min(12, Math.round(db * 10) / 10));
      const nextEq = { ...state.eq, [band]: clamped };
      state.eq = nextEq;
      setEq(nextEq);
      const keyMap: Record<keyof EqSettings, RoomDspEqKey> = {
        low: 'eqLow',
        mid: 'eqMid',
        high: 'eqHigh',
      };
      emitRoomAction({
        kind: 'dsp_eq',
        dspMode: state.dspMode,
        hallSlowdown: state.hallSlowdown,
        eq: nextEq,
        changedKeys: [keyMap[band]],
      });
    },
    [rejectIfHostLocked, emitRoomAction]
  );

  const resetEq = useCallback(() => {
    if (rejectIfHostLocked()) return;
    const state = liveStateRef.current;
    const nextEq = { ...DEFAULT_EQ };
    state.eq = nextEq;
    setEq(nextEq);
    emitRoomAction({
      kind: 'dsp_eq',
      dspMode: state.dspMode,
      hallSlowdown: state.hallSlowdown,
      eq: nextEq,
      changedKeys: ['eqLow', 'eqMid', 'eqHigh'],
    });
  }, [rejectIfHostLocked, emitRoomAction]);

  const addRoomTrack = useCallback(
    (track: Track, selectAndPlay = false) => {
      if (rejectIfHostLocked()) return;
      const normalized: Track = { ...track, isRoomTrack: true, sourceKind: 'room' };
      setRoomTracks((prev) => {
        const next = prev.some((t) => t.id === normalized.id) ? prev : [...prev, normalized];
        const base = liveStateRef.current.tracks.filter((t) => !t.isRoomTrack);
        const combined = [...base, ...next];
        liveStateRef.current.roomTracks = next;
        liveStateRef.current.tracks = combined;
        return next;
      });
      emitRoomAction({ kind: 'queue_add', track: normalized });

      if (selectAndPlay) {
        const idx = liveStateRef.current.tracks.findIndex((t) => t.id === normalized.id);
        if (idx !== -1) {
          playTrack(idx);
        } else {
          pendingSelectTrackIdRef.current = normalized.id;
        }
      }
    },
    [rejectIfHostLocked, emitRoomAction, playTrack]
  );

  const removeRoomTrack = useCallback(
    (trackId: string) => {
      if (rejectIfHostLocked()) return;
      const target = liveStateRef.current.tracks.find((t) => t.id === trackId);
      const idxInAll = liveStateRef.current.tracks.findIndex((t) => t.id === trackId);
      const wasPlayingDeleted = idxInAll !== -1 && idxInAll === liveStateRef.current.currentIndex;
      if (wasPlayingDeleted) {
        loadedTrackIdRef.current = null;
        loadTrackSource(null, false);
      }

      setRoomTracks((prev) => {
        const next = prev.filter((t) => t.id !== trackId);
        const base = liveStateRef.current.tracks.filter((t) => !t.isRoomTrack);
        const combined = [...base, ...next];
        liveStateRef.current.roomTracks = next;
        liveStateRef.current.tracks = combined;
        return next;
      });

      if (idxInAll !== -1) {
        setCurrentIndex((prevIdx) => {
          if (idxInAll < prevIdx) return Math.max(0, prevIdx - 1);
          if (idxInAll === prevIdx) {
            const nextLength = liveStateRef.current.tracks.length;
            return nextLength <= 0 ? 0 : Math.min(prevIdx, nextLength - 1);
          }
          return prevIdx;
        });
      }

      emitRoomAction({
        kind: 'queue_remove',
        trackId,
        storagePath: target?.storagePath,
      });
    },
    [rejectIfHostLocked, emitRoomAction, loadTrackSource]
  );

  const applyRemoteRoomTracks = useCallback((nextRoomTracks: Track[]) => {
    isApplyingRemoteRef.current = true;
    try {
      const normalized = nextRoomTracks.map((t) => ({
        ...t,
        isRoomTrack: true,
        sourceKind: 'room' as const,
      }));
      const base = liveStateRef.current.tracks.filter((t) => !t.isRoomTrack);
      const combined = [...base, ...normalized];
      liveStateRef.current.roomTracks = normalized;
      liveStateRef.current.tracks = combined;
      setRoomTracks(normalized);
    } finally {
      isApplyingRemoteRef.current = false;
    }
  }, []);

  const applyRemoteQueueChange = useCallback(
    (action: 'add' | 'remove', track?: Track, trackId?: string) => {
      isApplyingRemoteRef.current = true;
      try {
        if (action === 'add' && track) {
          const normalized: Track = { ...track, isRoomTrack: true, sourceKind: 'room' };
          const prevRoom = liveStateRef.current.roomTracks;
          const next = prevRoom.some((t) => t.id === normalized.id)
            ? prevRoom
            : [...prevRoom, normalized];
          const base = liveStateRef.current.tracks.filter((t) => !t.isRoomTrack);
          liveStateRef.current.roomTracks = next;
          liveStateRef.current.tracks = [...base, ...next];
          setRoomTracks(next);
        } else if (action === 'remove' && trackId) {
          const idxInAll = liveStateRef.current.tracks.findIndex((t) => t.id === trackId);
          if (idxInAll !== -1 && idxInAll === liveStateRef.current.currentIndex) {
            loadedTrackIdRef.current = null;
            loadTrackSource(null, false);
          }
          const next = liveStateRef.current.roomTracks.filter((t) => t.id !== trackId);
          const base = liveStateRef.current.tracks.filter((t) => !t.isRoomTrack);
          liveStateRef.current.roomTracks = next;
          liveStateRef.current.tracks = [...base, ...next];
          setRoomTracks(next);
          if (idxInAll !== -1) {
            setCurrentIndex((prevIdx) => {
              if (idxInAll < prevIdx) return Math.max(0, prevIdx - 1);
              if (idxInAll === prevIdx) {
                const len = liveStateRef.current.tracks.length;
                return len <= 0 ? 0 : Math.min(prevIdx, len - 1);
              }
              return prevIdx;
            });
          }
        }
      } finally {
        isApplyingRemoteRef.current = false;
      }
    },
    [loadTrackSource]
  );

  const applyRemoteDspEq = useCallback(
    (patch: { dspMode?: RadioDspMode; hallSlowdown?: boolean; eq?: EqSettings }) => {
      isApplyingRemoteRef.current = true;
      try {
        if (patch.dspMode !== undefined) {
          liveStateRef.current.dspMode = patch.dspMode;
          setDspModeState(patch.dspMode);
        }
        if (patch.hallSlowdown !== undefined) {
          liveStateRef.current.hallSlowdown = patch.hallSlowdown;
          setHallSlowdown(patch.hallSlowdown);
        }
        if (patch.eq !== undefined) {
          const clampedEq: EqSettings = {
            low: Math.max(-12, Math.min(12, patch.eq.low)),
            mid: Math.max(-12, Math.min(12, patch.eq.mid)),
            high: Math.max(-12, Math.min(12, patch.eq.high)),
          };
          liveStateRef.current.eq = clampedEq;
          setEq(clampedEq);
        }
      } finally {
        isApplyingRemoteRef.current = false;
      }
    },
    []
  );

  const applyRemoteSignalShield = useCallback((nextShield: boolean) => {
    isApplyingRemoteRef.current = true;
    try {
      liveStateRef.current.signalShield = nextShield;
      setSignalShield(nextShield);
    } finally {
      isApplyingRemoteRef.current = false;
    }
  }, []);

  const applyRemotePlayback = useCallback(
    async (args: RemotePlaybackApplyArgs): Promise<void> => {
      const seq = ++remotePlaySeqRef.current;
      let targetIdx = -1;
      let targetTrack: Track | null = null;

      isApplyingRemoteRef.current = true;
      try {
        const clampedSpeed = Math.max(0.5, Math.min(2, args.speed));
        liveStateRef.current.speed = clampedSpeed;
        liveStateRef.current.shuffle = args.shuffle;
        liveStateRef.current.repeatMode = args.repeatMode;
        setSpeedState(clampedSpeed);
        setShuffle(args.shuffle);
        setRepeatMode(args.repeatMode);

        targetIdx = liveStateRef.current.tracks.findIndex((t) => t.id === args.trackId);
        if (targetIdx === -1) return;
        targetTrack = liveStateRef.current.tracks[targetIdx];

        if (loadedTrackIdRef.current !== targetTrack.id) {
          loadedTrackIdRef.current = targetTrack.id;
          liveStateRef.current.currentIndex = targetIdx;
          liveStateRef.current.currentTrack = targetTrack;
          setCurrentIndex(targetIdx);
          loadTrackSource(
            {
              remoteUrl: targetTrack.remoteUrl,
              blob: targetTrack.blob,
              streamUrl: targetTrack.streamUrl,
            },
            false
          );
        }
      } finally {
        isApplyingRemoteRef.current = false;
      }

      if (!targetTrack) return;

      try {
        await whenReady();
      } catch {
        return;
      }

      if (seq !== remotePlaySeqRef.current) return;

      const expectedPos = Math.max(0, args.computeExpectedPos());
      engineSeekTo(expectedPos);

      if (args.isPlaying) {
        const ok = await playAsync();
        if (!ok && seq === remotePlaySeqRef.current) {
          args.onAutoplayBlocked?.(async () => {
            if (seq !== remotePlaySeqRef.current) return;
            const latestPos = Math.max(0, args.computeExpectedPos());
            engineSeekTo(latestPos);
            await playAsync();
          });
        }
      } else {
        enginePause();
      }
    },
    [loadTrackSource, whenReady, engineSeekTo, playAsync, enginePause]
  );

  const importAudioFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArray = Array.from(files);
      const validExt = /\.(mp3|wav|ogg|flac|m4a|opus|aac)$/i;
      const accepted = fileArray.filter(
        (f) => f.type.startsWith('audio/') || validExt.test(f.name)
      );

      if (accepted.length === 0) {
        setImportStatus('UNSUPPORTED FORMAT // MP3, WAV, OGG, FLAC, M4A, OPUS, AAC');
        setTimeout(() => setImportStatus(null), 4000);
        return { added: 0, errors: fileArray.length };
      }

      setIsImporting(true);
      setImportStatus(`SPLICING ${accepted.length} TAPE${accepted.length > 1 ? 'S' : ''}...`);

      const newlyAdded: Track[] = [];
      let errors = 0;

      for (let i = 0; i < accepted.length; i++) {
        const file = accepted[i];
        if (accepted.length > 3) {
          setImportStatus(`SPLICING ${i + 1}/${accepted.length}: ${file.name}`);
        }
        try {
          const rec = await saveAudioFile(file);
          newlyAdded.push(recordToTrack(rec));
        } catch {
          errors += 1;
        }
      }

      if (newlyAdded.length > 0) {
        pendingSelectTrackIdRef.current = newlyAdded[0].id;
        setSavedTracks((prev) => [...prev, ...newlyAdded]);
        setImportStatus(
          `SPLICED ${newlyAdded.length} TAPE${newlyAdded.length > 1 ? 'S' : ''} INTO ARCHIVE`
        );
      } else {
        setImportStatus('FAILED TO DECODE AUDIO TAPE');
      }

      setIsImporting(false);
      setTimeout(() => setImportStatus(null), 4500);
      return { added: newlyAdded.length, errors };
    },
    [recordToTrack]
  );

  // Select newly imported or unlocked track once tracks list updates
  useEffect(() => {
    const targetId = pendingSelectTrackIdRef.current;
    if (!targetId) return;
    const idx = tracks.findIndex((t) => t.id === targetId);
    if (idx !== -1) {
      pendingSelectTrackIdRef.current = null;
      shouldAutoplayNextRef.current = true;
      setCurrentIndex(idx);
    }
  }, [tracks]);

  const removeSavedTrack = useCallback(
    async (id: string) => {
      const idxInAll = tracks.findIndex((t) => t.id === id);
      if (idxInAll === -1 || tracks[idxInAll]?.isBuiltIn) return;

      const wasPlayingDeleted = idxInAll === currentIndex;
      if (wasPlayingDeleted) {
        loadedTrackIdRef.current = null;
        loadTrackSource(null, false);
      }

      revokeCoverUrl(id);

      try {
        await deleteSavedTrack(id);
      } catch {
        // ignore IndexedDB delete failure
      }

      setSavedTracks((prev) => prev.filter((t) => t.id !== id));

      setCurrentIndex((prevIdx) => {
        if (idxInAll < prevIdx) return Math.max(0, prevIdx - 1);
        if (idxInAll === prevIdx) {
          const nextLength = tracks.length - 1;
          return nextLength <= 0 ? 0 : Math.min(prevIdx, nextLength - 1);
        }
        return prevIdx;
      });
    },
    [tracks, currentIndex, loadTrackSource, revokeCoverUrl]
  );

  const unlockOvergrownReel = useCallback(() => {
    try {
      localStorage.setItem(STORAGE_KEYS.overgrownUnlocked, 'true');
    } catch {
      // ignore storage errors
    }
    const secretTape = getOvergrownTape();
    pendingSelectTrackIdRef.current = secretTape.id;
    setOvergrownUnlocked(true);
    setOvergrownToast('HIDDEN REEL UNEARTHED // SIGNAL 00');
    if (overgrownTimerRef.current) clearTimeout(overgrownTimerRef.current);
    overgrownTimerRef.current = setTimeout(() => setOvergrownToast(null), 4200);
  }, []);

  // Media Session API integration (including embedded cover art when present)
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator) || !currentTrack) return;

    try {
      const artwork: MediaImage[] = currentTrack.coverUrl
        ? [
            {
              src: currentTrack.coverUrl,
              sizes: '512x512',
              type: currentTrack.coverBlob?.type || 'image/jpeg',
            },
          ]
        : [];
      navigator.mediaSession.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'MOSS // QZ-07',
        artwork,
      });
    } catch {
      // ignore MediaMetadata errors
    }

    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';

    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler | null]> = [
      ['play', () => play()],
      ['pause', () => pause()],
      ['previoustrack', () => prevTrack()],
      ['nexttrack', () => nextTrack()],
      [
        'seekto',
        (details) => {
          if (typeof details.seekTime === 'number') {
            seekTo(details.seekTime);
          }
        },
      ],
    ];

    for (const [action, handler] of handlers) {
      try {
        navigator.mediaSession.setActionHandler(action, handler);
      } catch {
        // unsupported action
      }
    }
  }, [currentTrack, isPlaying, play, pause, prevTrack, nextTrack, seekTo]);

  // Global keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.ctrlKey || e.metaKey || e.altKey) return;

      switch (e.code) {
        case 'Space':
          e.preventDefault();
          togglePlayPause();
          break;
        case 'ArrowLeft':
          e.preventDefault();
          skipBack();
          break;
        case 'ArrowRight':
          e.preventDefault();
          skipForward();
          break;
        case 'KeyN':
          e.preventDefault();
          nextTrack();
          break;
        case 'KeyP':
          e.preventDefault();
          prevTrack();
          break;
        case 'KeyM':
          e.preventDefault();
          toggleMute();
          break;
        case 'KeyS':
          e.preventDefault();
          toggleShuffle();
          break;
        case 'KeyR':
          e.preventDefault();
          cycleRepeatMode();
          break;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    togglePlayPause,
    skipBack,
    skipForward,
    nextTrack,
    prevTrack,
    toggleMute,
    toggleShuffle,
    cycleRepeatMode,
  ]);

  return (
    <PlayerContext.Provider
      value={{
        tracks,
        roomTracks,
        filteredTracks,
        tapeFilter,
        setTapeFilter,
        currentIndex,
        currentTrack,
        upcomingTrack,
        dspMode,
        activeDspMeta,
        setDspMode,
        hallSlowdown,
        toggleHallSlowdown,
        eq,
        setEqBand,
        resetEq,
        isReady,
        isPlaying,
        isImporting,
        importStatus,
        playbackToast,
        showPlaybackToast,
        overgrownUnlocked,
        overgrownToast,
        currentTime,
        duration,
        volume,
        isMuted,
        speed,
        shuffle,
        repeatMode,
        signalShield,
        isControlsLocked,
        setHostControlsLocked,
        analyserNode,
        whenReady,
        getCurrentTime,
        seekSilent: engineSeekTo,
        setPlaybackRate,
        isBuffering,
        playAsync,
        unlockAudio,
        getFrequencyData,
        getWaveformData,
        getAudioEnergy,
        play,
        pause,
        togglePlayPause,
        playTrack,
        nextTrack,
        prevTrack,
        skipBack,
        skipForward,
        seekTo,
        setVolume,
        toggleMute,
        cycleSpeed,
        toggleShuffle,
        cycleRepeatMode,
        toggleSignalShield,
        importAudioFiles,
        removeSavedTrack,
        addRoomTrack,
        removeRoomTrack,
        unlockOvergrownReel,
        setSuppressAutoAdvance,
        registerRoomPlayerListener,
        applyRemoteRoomTracks,
        applyRemoteQueueChange,
        applyRemotePlayback,
        applyRemoteDspEq,
        applyRemoteSignalShield,
      }}
    >
      {children}
    </PlayerContext.Provider>
  );
}

export function usePlayer() {
  const ctx = useContext(PlayerContext);
  if (!ctx) {
    throw new Error('usePlayer must be used within a PlayerProvider');
  }
  return ctx;
}
