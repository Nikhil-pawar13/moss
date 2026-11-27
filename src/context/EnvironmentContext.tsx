'use client';

import React, {
  createContext,
  useContext,
  useRef,
  useEffect,
  useState,
  useCallback,
} from 'react';
import {
  useAmbientAudio,
  type AmbientChannel,
  type AmbientLevels,
} from '@/hooks/useAmbientAudio';

const STORAGE_KEYS = {
  flashlight: 'moss_flashlight',
  secretLog: 'moss_secret_log_unlocked',
} as const;

let fxCtx: AudioContext | null = null;

function getFxContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  if (!fxCtx) {
    fxCtx = new AudioCtx();
  }
  if (fxCtx.state === 'suspended') {
    fxCtx.resume().catch(() => {});
  }
  return fxCtx;
}

/** Crisp synthesized 45ms Web Audio mechanical switch click */
function playSwitchClick() {
  const ctx = getFxContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const dur = 0.045;
  const sampleCount = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, sampleCount, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < sampleCount; i++) {
    const env = Math.exp(-i / (sampleCount * 0.22));
    data[i] = (Math.random() * 2 - 1) * env;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const bp = ctx.createBiquadFilter();
  bp.type = 'bandpass';
  bp.frequency.value = 2600;
  bp.Q.value = 1.8;

  const osc = ctx.createOscillator();
  osc.type = 'triangle';
  osc.frequency.setValueAtTime(1600, now);
  osc.frequency.exponentialRampToValueAtTime(320, now + 0.024);

  const clickGain = ctx.createGain();
  clickGain.gain.setValueAtTime(0.24, now);
  clickGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

  noise.connect(bp);
  bp.connect(clickGain);
  osc.connect(clickGain);
  clickGain.connect(ctx.destination);

  noise.start(now);
  noise.stop(now + dur);
  osc.start(now);
  osc.stop(now + 0.028);
}

/** Brief 140ms electrical spark & ballast buzz */
function playElectricalSpark() {
  const ctx = getFxContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const dur = 0.14;
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur));
  const buffer = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < len; i++) {
    const crackle = Math.random() > 0.72 ? (Math.random() * 2 - 1) : 0;
    const env = Math.exp(-i / (len * 0.45));
    data[i] = (crackle * 0.8 + (Math.random() * 2 - 1) * 0.25) * env;
  }

  const noise = ctx.createBufferSource();
  noise.buffer = buffer;

  const hp = ctx.createBiquadFilter();
  hp.type = 'highpass';
  hp.frequency.value = 1900;

  const buzz = ctx.createOscillator();
  buzz.type = 'sawtooth';
  buzz.frequency.setValueAtTime(120, now);
  buzz.frequency.linearRampToValueAtTime(95, now + dur);

  const buzzGain = ctx.createGain();
  buzzGain.gain.setValueAtTime(0.08, now);
  buzzGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

  const sparkGain = ctx.createGain();
  sparkGain.gain.setValueAtTime(0.2, now);
  sparkGain.gain.exponentialRampToValueAtTime(0.001, now + dur);

  noise.connect(hp);
  hp.connect(sparkGain);
  sparkGain.connect(ctx.destination);

  buzz.connect(buzzGain);
  buzzGain.connect(ctx.destination);

  noise.start(now);
  noise.stop(now + dur);
  buzz.start(now);
  buzz.stop(now + dur);
}

/** Subtle encrypted-signal two-tone chime */
function playEncryptedChime() {
  const ctx = getFxContext();
  if (!ctx) return;

  const now = ctx.currentTime;
  const notes = [880, 1174.66, 1567.98];

  notes.forEach((freq, idx) => {
    const start = now + idx * 0.065;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq, start);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.linearRampToValueAtTime(0.09, start + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + 0.34);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + 0.36);
  });
}

export type RoomEnvControlKey = AmbientChannel | 'ambientMuted' | 'emergencyLampOn';

export interface RoomEnvAction {
  changedKeys: RoomEnvControlKey[];
  levels: AmbientLevels;
  isMuted: boolean;
  emergencyLampOn: boolean;
}

interface EnvironmentContextValue {
  levels: AmbientLevels;
  isMuted: boolean;
  isAnyActive: boolean;
  totalEnergy: number;
  ambientLevelsRef: React.RefObject<{ levels: AmbientLevels; isMuted: boolean }>;
  setChannelLevel: (channel: AmbientChannel, value: number) => void;
  toggleMute: () => void;
  killAll: () => void;
  flashlightOn: boolean;
  emergencyLampOn: boolean;
  secretLogUnlocked: boolean;
  hasToggledFlashlight: boolean;
  cinemaMode: boolean;
  isEnvLocked: boolean;
  setEnvControlsLocked: (locked: boolean) => void;
  toggleFlashlight: () => void;
  toggleEmergencyLamp: () => void;
  unlockSecretLog: () => void;
  toggleCinemaMode: () => void;
  setCinemaMode: (active: boolean) => void;
  registerRoomEnvListener: (cb: ((action: RoomEnvAction) => void) | null) => void;
  applyRemoteEnvironment: (patch: {
    levels?: Partial<AmbientLevels>;
    isMuted?: boolean;
    emergencyLampOn?: boolean;
  }) => void;
}

const EnvironmentContext = createContext<EnvironmentContextValue | null>(null);

export function EnvironmentProvider({ children }: { children: React.ReactNode }) {
  const ambient = useAmbientAudio();
  const ambientLevelsRef = useRef<{ levels: AmbientLevels; isMuted: boolean }>({
    levels: ambient.levels,
    isMuted: ambient.isMuted,
  });

  const [flashlightOn, setFlashlightOn] = useState(false);
  const [emergencyLampOn, setEmergencyLampOn] = useState(true);
  const [secretLogUnlocked, setSecretLogUnlocked] = useState(false);
  const [hasToggledFlashlight, setHasToggledFlashlight] = useState(false);
  const [cinemaMode, setCinemaModeState] = useState(false);
  const [isEnvLocked, setIsEnvLocked] = useState(false);
  const [hydrated, setHydrated] = useState(false);

  // Second-layer anti-loop guard only; not sufficient alone because React state and async
  // callbacks settle on subsequent renders. Primary anti-loop emits only from user handlers.
  const isApplyingRemoteRef = useRef(false);
  const isEnvLockedRef = useRef(false);
  const roomEnvListenerRef = useRef<((action: RoomEnvAction) => void) | null>(null);
  const lampRef = useRef(emergencyLampOn);

  useEffect(() => {
    ambientLevelsRef.current = {
      levels: ambient.levels,
      isMuted: ambient.isMuted,
    };
    lampRef.current = emergencyLampOn;
  }, [ambient.levels, ambient.isMuted, emergencyLampOn]);

  useEffect(() => {
    let active = true;
    queueMicrotask(() => {
      if (!active) return;
      try {
        const savedFlash = localStorage.getItem(STORAGE_KEYS.flashlight);
        if (savedFlash === 'true' || savedFlash === 'false') {
          setFlashlightOn(savedFlash === 'true');
        } else {
          setFlashlightOn(window.innerWidth >= 768);
        }

        const savedSecret = localStorage.getItem(STORAGE_KEYS.secretLog);
        if (savedSecret === 'true') {
          setSecretLogUnlocked(true);
        }
      } catch {
        if (typeof window !== 'undefined') {
          setFlashlightOn(window.innerWidth >= 768);
        }
      } finally {
        setHydrated(true);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!hydrated) return;
    try {
      localStorage.setItem(STORAGE_KEYS.flashlight, String(flashlightOn));
      localStorage.setItem(STORAGE_KEYS.secretLog, String(secretLogUnlocked));
    } catch {
      // ignore storage errors
    }
  }, [hydrated, flashlightOn, secretLogUnlocked]);

  const setEnvControlsLocked = useCallback((locked: boolean) => {
    isEnvLockedRef.current = locked;
    setIsEnvLocked(locked);
  }, []);

  const registerRoomEnvListener = useCallback((cb: ((action: RoomEnvAction) => void) | null) => {
    roomEnvListenerRef.current = cb;
  }, []);

  const applyRemoteEnvironment = useCallback(
    (patch: {
      levels?: Partial<AmbientLevels>;
      isMuted?: boolean;
      emergencyLampOn?: boolean;
    }) => {
      isApplyingRemoteRef.current = true;
      try {
        if (patch.levels !== undefined || patch.isMuted !== undefined) {
          ambient.applyRemoteAmbient({ levels: patch.levels, isMuted: patch.isMuted });
        }
        if (patch.emergencyLampOn !== undefined) {
          lampRef.current = patch.emergencyLampOn;
          setEmergencyLampOn(patch.emergencyLampOn);
        }
      } finally {
        isApplyingRemoteRef.current = false;
      }
    },
    [ambient]
  );

  const handleSetChannelLevel = useCallback(
    (channel: AmbientChannel, value: number) => {
      if (isEnvLockedRef.current && !isApplyingRemoteRef.current) return;
      const clamped = Math.max(0, Math.min(1, value));
      ambient.setChannelLevel(channel, clamped);
      if (!isApplyingRemoteRef.current) {
        roomEnvListenerRef.current?.({
          changedKeys: [channel],
          levels: { ...ambientLevelsRef.current.levels, [channel]: clamped },
          isMuted: ambientLevelsRef.current.isMuted,
          emergencyLampOn: lampRef.current,
        });
      }
    },
    [ambient]
  );

  const handleToggleAmbientMute = useCallback(() => {
    if (isEnvLockedRef.current && !isApplyingRemoteRef.current) return;
    const nextMuted = !ambientLevelsRef.current.isMuted;
    ambient.toggleMute();
    if (!isApplyingRemoteRef.current) {
      roomEnvListenerRef.current?.({
        changedKeys: ['ambientMuted'],
        levels: { ...ambientLevelsRef.current.levels },
        isMuted: nextMuted,
        emergencyLampOn: lampRef.current,
      });
    }
  }, [ambient]);

  const handleKillAllAmbient = useCallback(() => {
    if (isEnvLockedRef.current && !isApplyingRemoteRef.current) return;
    ambient.killAll();
    if (!isApplyingRemoteRef.current) {
      roomEnvListenerRef.current?.({
        changedKeys: ['rain', 'wind', 'hiss', 'rumble', 'ambientMuted'],
        levels: { rain: 0, wind: 0, hiss: 0, rumble: 0 },
        isMuted: false,
        emergencyLampOn: lampRef.current,
      });
    }
  }, [ambient]);

  const toggleFlashlight = useCallback(() => {
    playSwitchClick();
    setHasToggledFlashlight(true);
    setFlashlightOn((prev) => !prev);
  }, []);

  const toggleEmergencyLamp = useCallback(() => {
    if (isEnvLockedRef.current && !isApplyingRemoteRef.current) return;
    playElectricalSpark();
    const nextLamp = !lampRef.current;
    lampRef.current = nextLamp;
    setEmergencyLampOn(nextLamp);
    if (!isApplyingRemoteRef.current) {
      roomEnvListenerRef.current?.({
        changedKeys: ['emergencyLampOn'],
        levels: { ...ambientLevelsRef.current.levels },
        isMuted: ambientLevelsRef.current.isMuted,
        emergencyLampOn: nextLamp,
      });
    }
  }, []);

  const unlockSecretLog = useCallback(() => {
    playEncryptedChime();
    setSecretLogUnlocked(true);
  }, []);

  const toggleCinemaMode = useCallback(() => {
    setCinemaModeState((prev) => !prev);
  }, []);

  const setCinemaMode = useCallback((active: boolean) => {
    setCinemaModeState(active);
  }, []);

  // Global keyboard shortcuts: F toggles flashlight, C toggles Cinema Mode, Escape exits Cinema Mode
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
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
      if (e.code === 'KeyF') {
        e.preventDefault();
        toggleFlashlight();
      } else if (e.code === 'KeyC') {
        e.preventDefault();
        toggleCinemaMode();
      } else if (e.code === 'Escape') {
        setCinemaModeState((prev) => (prev ? false : prev));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [toggleFlashlight, toggleCinemaMode]);

  return (
    <EnvironmentContext.Provider
      value={{
        levels: ambient.levels,
        isMuted: ambient.isMuted,
        isAnyActive: ambient.isAnyActive,
        totalEnergy: ambient.totalEnergy,
        ambientLevelsRef,
        setChannelLevel: handleSetChannelLevel,
        toggleMute: handleToggleAmbientMute,
        killAll: handleKillAllAmbient,
        flashlightOn,
        emergencyLampOn,
        secretLogUnlocked,
        hasToggledFlashlight,
        cinemaMode,
        isEnvLocked,
        setEnvControlsLocked,
        toggleFlashlight,
        toggleEmergencyLamp,
        unlockSecretLog,
        toggleCinemaMode,
        setCinemaMode,
        registerRoomEnvListener,
        applyRemoteEnvironment,
      }}
    >
      {children}
    </EnvironmentContext.Provider>
  );
}

export function useEnvironment() {
  const ctx = useContext(EnvironmentContext);
  if (!ctx) {
    throw new Error('useEnvironment must be used within an EnvironmentProvider');
  }
  return ctx;
}
