'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { usePlayer } from '@/context/PlayerContext';
import { useHorrorAudio } from '@/hooks/useHorrorAudio';

export type ThreatLevel = 0 | 1 | 2 | 3;
export type GlitchState = null | 'proximity' | 'subtitle' | 'cctv_shadow' | 'veins';

const CORRUPT_SUBTITLES = [
  'do not turn around',
  'it followed the carrier wave',
  'sector 7 containment failed',
  'spores detected inside booth',
  'stop clicking. it hears you.',
];

const COOLDOWN_MS = 150_000;

export interface ThreatEngineRoomOptions {
  suppressRandom?: boolean;
  onHostThreatEvent?: (level: ThreatLevel) => void;
}

export function useThreatEngine(bootActive: boolean, roomOptions?: ThreatEngineRoomOptions) {
  const { signalShield } = usePlayer();
  const { playClickerBurst, playDreadDrone, playStaticTear } = useHorrorAudio();

  const [threatLevel, setThreatLevel] = useState<ThreatLevel>(0);
  const [signalIntegrity, setSignalIntegrity] = useState(98);
  const [glitchState, setGlitchState] = useState<GlitchState>(null);
  const [subtitleGlitchText, setSubtitleGlitchText] = useState(CORRUPT_SUBTITLES[0]);
  const [breachActive, setBreachActive] = useState(false);
  const [stalkerSpot, setStalkerSpot] = useState<0 | 1 | 2 | 3>(0);

  const suppressRandom = Boolean(roomOptions?.suppressRandom);
  const onHostThreatEventRef = useRef(roomOptions?.onHostThreatEvent);
  useEffect(() => {
    onHostThreatEventRef.current = roomOptions?.onHostThreatEvent;
  }, [roomOptions?.onHostThreatEvent]);

  const cooldownUntilRef = useRef<number>(0);
  const clickTimestampsRef = useRef<number[]>([]);
  const glitchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const provokeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const anomalyCountRef = useRef(0);

  const clearGlitch = useCallback(() => {
    if (glitchTimerRef.current) {
      clearTimeout(glitchTimerRef.current);
      glitchTimerRef.current = null;
    }
    setGlitchState(null);
  }, []);

  // Immediately reset and lock at Level 0 when Signal Shield is active
  useEffect(() => {
    if (signalShield) {
      if (provokeTimerRef.current) {
        clearTimeout(provokeTimerRef.current);
        provokeTimerRef.current = null;
      }
      anomalyCountRef.current = 0;
      queueMicrotask(() => {
        clearGlitch();
        setThreatLevel(0);
        setBreachActive(false);
        setSignalIntegrity(98);
      });
    }
  }, [signalShield, clearGlitch]);

  const triggerGlitch = useCallback(
    (type: Exclude<GlitchState, null>, durationMs: number) => {
      if (signalShield) return;
      if (glitchTimerRef.current) clearTimeout(glitchTimerRef.current);
      if (type === 'subtitle') {
        setSubtitleGlitchText(
          CORRUPT_SUBTITLES[Math.floor(Math.random() * CORRUPT_SUBTITLES.length)]
        );
      }
      setGlitchState(type);
      glitchTimerRef.current = setTimeout(() => {
        setGlitchState(null);
        glitchTimerRef.current = null;
      }, durationMs);
    },
    [signalShield]
  );

  const enterLevel2 = useCallback(() => {
    if (signalShield || Date.now() < cooldownUntilRef.current) return;
    setStalkerSpot(Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3);
    setThreatLevel(2);
    setSignalIntegrity((prev) => Math.max(45, prev - 18));
    playDreadDrone(0.7);
    triggerGlitch('cctv_shadow', 2200);
  }, [signalShield, playDreadDrone, triggerGlitch]);

  const triggerBreach = useCallback(() => {
    if (signalShield) return;
    clearGlitch();
    setThreatLevel(3);
    setBreachActive(true);
  }, [signalShield, clearGlitch]);

  const completeBreach = useCallback(() => {
    setBreachActive(false);
    setThreatLevel(0);
    setSignalIntegrity(96);
    anomalyCountRef.current = 0;
    cooldownUntilRef.current = Date.now() + COOLDOWN_MS;
  }, []);

  // Manual escalation (Level 2 -> Level 3) for testing or provocation
  const provokeBreach = useCallback(() => {
    if (signalShield) return;
    cooldownUntilRef.current = 0;
    if (provokeTimerRef.current) clearTimeout(provokeTimerRef.current);

    if (threatLevel < 2) {
      setStalkerSpot(Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3);
      setThreatLevel(2);
      onHostThreatEventRef.current?.(2);
      setSignalIntegrity(32);
      playStaticTear();
      playDreadDrone(0.85);
      triggerGlitch('cctv_shadow', 1100);
      provokeTimerRef.current = setTimeout(() => {
        triggerBreach();
        onHostThreatEventRef.current?.(3);
      }, 1150);
    } else {
      triggerBreach();
      onHostThreatEventRef.current?.(3);
    }
  }, [signalShield, threatLevel, playStaticTear, playDreadDrone, triggerGlitch, triggerBreach]);

  // Countermeasure during Level 2
  const purgeSignal = useCallback(() => {
    if (signalShield || threatLevel === 0) return;
    playStaticTear();
    clearGlitch();
    const nextLevel: ThreatLevel = threatLevel >= 2 ? 1 : 0;
    setThreatLevel(nextLevel);
    onHostThreatEventRef.current?.(nextLevel);
    setSignalIntegrity((prev) => Math.min(96, prev + 28));
  }, [signalShield, threatLevel, playStaticTear, clearGlitch]);

  // Optional threat nudge when decrypting corrupted archive log entries
  const nudgeThreat = useCallback(() => {
    if (signalShield || bootActive || breachActive) return;
    cooldownUntilRef.current = 0;
    if (threatLevel === 0) {
      setThreatLevel(1);
      onHostThreatEventRef.current?.(1);
      setSignalIntegrity((prev) => Math.max(66, prev - 12));
      playClickerBurst();
      triggerGlitch('subtitle', 2200);
    } else if (threatLevel === 1) {
      enterLevel2();
      onHostThreatEventRef.current?.(2);
    } else {
      playStaticTear();
      setSignalIntegrity((prev) => Math.max(24, prev - 9));
      triggerGlitch('cctv_shadow', 1800);
    }
  }, [
    signalShield,
    bootActive,
    breachActive,
    threatLevel,
    playClickerBurst,
    playStaticTear,
    triggerGlitch,
    enterLevel2,
  ]);

  // Gentle threat nudge from world interactions (e.g. clicking CCTV sensor)
  const nudgeThreatGentle = useCallback(() => {
    if (signalShield || bootActive || breachActive) return;
    cooldownUntilRef.current = 0;
    if (threatLevel === 0) {
      setThreatLevel(1);
      onHostThreatEventRef.current?.(1);
      setSignalIntegrity((prev) => Math.max(72, prev - 6));
      playStaticTear();
    } else if (threatLevel === 1) {
      setSignalIntegrity((prev) => Math.max(48, prev - 8));
      triggerGlitch('cctv_shadow', 1500);
    } else {
      setSignalIntegrity((prev) => Math.max(24, prev - 5));
    }
  }, [signalShield, bootActive, breachActive, threatLevel, playStaticTear, triggerGlitch]);

  // Interaction spike tracking (suppressed when inside a room)
  const registerInteraction = useCallback(() => {
    if (signalShield || bootActive || breachActive || suppressRandom) return;
    if (Date.now() < cooldownUntilRef.current) return;

    const now = Date.now();
    clickTimestampsRef.current = [
      ...clickTimestampsRef.current.filter((t) => now - t < 6000),
      now,
    ];

    if (clickTimestampsRef.current.length >= 6) {
      clickTimestampsRef.current = [];
      if (threatLevel === 0) {
        setThreatLevel(1);
        setSignalIntegrity((prev) => Math.max(68, prev - 10));
        playClickerBurst();
        triggerGlitch('subtitle', 1800);
      } else if (threatLevel === 1) {
        enterLevel2();
      }
    }
  }, [
    signalShield,
    bootActive,
    breachActive,
    suppressRandom,
    threatLevel,
    playClickerBurst,
    triggerGlitch,
    enterLevel2,
  ]);

  // Atmospheric Level 0 -> Level 1 -> Level 2 pacing (suppressed while in a room)
  useEffect(() => {
    if (signalShield || bootActive || breachActive || suppressRandom) return;

    let timer: ReturnType<typeof setTimeout>;

    const scheduleNext = () => {
      if (threatLevel === 0) {
        const delay = 25_000 + Math.random() * 15_000; // 25–40s after boot/recovery
        timer = setTimeout(() => {
          if (Date.now() < cooldownUntilRef.current) {
            scheduleNext();
            return;
          }
          setThreatLevel(1);
          setSignalIntegrity((prev) => Math.max(76, prev - 8));
        }, delay);
      } else if (threatLevel === 1) {
        const delay = 30_000 + Math.random() * 25_000; // 30–55s micro-glitch cadence
        timer = setTimeout(() => {
          if (Date.now() < cooldownUntilRef.current) {
            scheduleNext();
            return;
          }
          anomalyCountRef.current += 1;
          const roll = Math.random();

          if (roll < 0.34) {
            triggerGlitch('proximity', 3200);
            setSignalIntegrity((prev) => Math.max(55, prev - 7));
          } else if (roll < 0.68) {
            triggerGlitch('subtitle', 1800);
            playClickerBurst();
          } else {
            playStaticTear();
            triggerGlitch('cctv_shadow', 2000);
            setSignalIntegrity((prev) => Math.max(50, prev - 9));
          }

          if (anomalyCountRef.current >= 3) {
            enterLevel2();
          }
        }, delay);
      }
    };

    scheduleNext();
    return () => clearTimeout(timer);
  }, [
    signalShield,
    bootActive,
    breachActive,
    suppressRandom,
    threatLevel,
    triggerGlitch,
    playClickerBurst,
    playStaticTear,
    enterLevel2,
  ]);

  // Additive host-authoritative hook for synchronized rooms
  const applyRemoteThreat = useCallback(
    (level: ThreatLevel) => {
      if (signalShield || bootActive) return;
      clearGlitch();
      if (level === 0) {
        setBreachActive(false);
        setThreatLevel(0);
        setSignalIntegrity(96);
        anomalyCountRef.current = 0;
      } else if (level === 1) {
        setBreachActive(false);
        setThreatLevel(1);
        setSignalIntegrity((prev) => Math.max(66, prev - 10));
        playClickerBurst();
        triggerGlitch('subtitle', 1800);
      } else if (level === 2) {
        setStalkerSpot(Math.floor(Math.random() * 4) as 0 | 1 | 2 | 3);
        setThreatLevel(2);
        setSignalIntegrity((prev) => Math.max(36, prev - 16));
        playDreadDrone(0.75);
        triggerGlitch('cctv_shadow', 2200);
      } else {
        setThreatLevel(3);
        setBreachActive(true);
      }
    },
    [signalShield, bootActive, clearGlitch, playClickerBurst, playDreadDrone, triggerGlitch]
  );

  // Level 2 integrity drain -> Level 3 breach if unpurged (< 20%)
  useEffect(() => {
    if (signalShield || threatLevel !== 2 || breachActive) return;

    const interval = setInterval(() => {
      setSignalIntegrity((prev) => {
        const next = prev - 7;
        if (next < 20) {
          triggerBreach();
          return 12;
        }
        return next;
      });
    }, 3500);

    return () => clearInterval(interval);
  }, [signalShield, threatLevel, breachActive, triggerBreach]);

  useEffect(() => {
    return () => {
      if (glitchTimerRef.current) clearTimeout(glitchTimerRef.current);
      if (provokeTimerRef.current) clearTimeout(provokeTimerRef.current);
    };
  }, []);

  return {
    threatLevel: signalShield ? (0 as ThreatLevel) : threatLevel,
    signalIntegrity: signalShield ? 100 : signalIntegrity,
    glitchState: signalShield ? null : glitchState,
    subtitleGlitchText,
    breachActive: signalShield ? false : breachActive,
    stalkerSpot,
    registerInteraction,
    provokeBreach,
    purgeSignal,
    nudgeThreat,
    nudgeThreatGentle,
    triggerBreach,
    completeBreach,
    applyRemoteThreat,
  };
}
