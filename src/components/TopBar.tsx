'use client';

import { useState, useEffect } from 'react';
import { usePlayer } from '@/context/PlayerContext';
import { useEnvironment } from '@/context/EnvironmentContext';
import { useRoom } from '@/context/RoomContext';
import { useSyncStatus, type SyncState } from '@/lib/syncStatus';
import MossMark from '@/components/MossMark';
import type { GlitchState, ThreatLevel } from '@/hooks/useThreatEngine';

function getSyncTone(state: SyncState) {
  if (state === 'LOCKED' || state === 'STANDBY') {
    return {
      dot: 'bg-moss-bright',
      badge: 'border-moss/55 bg-moss/15 hover:bg-moss/25 text-moss-bright',
    };
  }
  if (state === 'OFFLINE') {
    return {
      dot: 'bg-red-500',
      badge: 'border-blood/75 bg-blood/20 hover:bg-blood/30 text-bone',
    };
  }
  return {
    dot: 'bg-amber-400',
    badge: 'border-amber-400/60 bg-amber-500/15 hover:bg-amber-500/25 text-amber-300',
  };
}

interface TopBarProps {
  weather?: { temp: string; condition: string };
  listenerCount: number;
  threatLevel: ThreatLevel;
  signalIntegrity: number;
  glitchState: GlitchState;
  onPurgeSignal: () => void;
  onOpenSquad?: () => void;
}

function ISTClock() {
  const [time, setTime] = useState({ h: '--', m: '--', s: '--', showColon: true });

  useEffect(() => {
    function update() {
      const now = new Date();
      const ist = new Date(
        now.getTime() + 5.5 * 60 * 60 * 1000 + now.getTimezoneOffset() * 60 * 1000
      );
      setTime({
        h: String(ist.getHours()).padStart(2, '0'),
        m: String(ist.getMinutes()).padStart(2, '0'),
        s: String(ist.getSeconds()).padStart(2, '0'),
        showColon: ist.getSeconds() % 2 === 0,
      });
    }
    update();
    const interval = setInterval(update, 500);
    return () => clearInterval(interval);
  }, []);

  const timeStr = `${time.h}:${time.m}:${time.s}`;

  return (
    <div className="inline-flex items-center shrink-0 whitespace-nowrap font-mono text-[11px] text-bone">
      <span className="tabular-nums" aria-label={`Time ${timeStr}`}>
        {time.h}
        <span className={time.showColon ? 'opacity-100' : 'opacity-25'}>:</span>
        {time.m}
        <span className={time.showColon ? 'opacity-100' : 'opacity-25'}>:</span>
        {time.s}
      </span>
      <span className="ml-1.5 text-moss hidden sm:inline">IST</span>
    </div>
  );
}

function getRainLabel(rain: number): string {
  if (rain <= 0) return 'DAMP';
  if (rain <= 0.35) return 'MIST';
  if (rain <= 0.7) return 'RAIN';
  return 'STORM';
}

export default function TopBar({
  listenerCount,
  threatLevel,
  signalIntegrity,
  glitchState,
  onPurgeSignal,
  onOpenSquad,
}: TopBarProps) {
  const { activeDspMeta, signalShield, toggleSignalShield, unlockAudio } = usePlayer();
  const { inRoom, roomCode, peers, isGuestLocked, resyncNow } = useRoom();
  const syncStatus = useSyncStatus();
  const {
    levels,
    isMuted: isAmbientMuted,
    isAnyActive,
    flashlightOn,
    toggleFlashlight,
    cinemaMode,
    toggleCinemaMode,
  } = useEnvironment();

  const isProximitySpoof = !signalShield && glitchState === 'proximity';

  const rainLevel = isAmbientMuted ? 0 : levels.rain;
  const windLevel = isAmbientMuted ? 0 : levels.wind;
  const sectorWeatherLabel = `${getRainLabel(rainLevel)} // ${String(
    Math.round(4 + windLevel * 30)
  ).padStart(2, '0')} KT`;

  return (
    <>
      <header
        className={`fixed top-0 left-0 right-0 z-50 h-7 bg-qz-surface/78 backdrop-blur-md border-b border-moss-dim/45 shadow-[inset_0_1px_0_rgba(180,212,156,0.08)] px-4 flex items-center justify-between gap-2 select-none font-mono text-[11px] transition-all duration-300 ${
          cinemaMode ? 'md:-translate-y-full md:opacity-0 md:pointer-events-none' : ''
        }`}
      >
        {/* Left telemetry */}
        <div className="flex items-center gap-2 min-w-0">
          <span className="flex items-center gap-1.5 text-moss-bright font-semibold tracking-wider flex-shrink-0">
            <MossMark size={16} className="rounded-[3px] flex-shrink-0" />
            <span className="w-1.5 h-1.5 rounded-full bg-moss-bright animate-pulse" />
            QZ-07 // LIVE
          </span>
          <span className="text-moss-dim hidden lg:inline">|</span>
          <span className="text-bone/80 truncate hidden lg:inline">
            {activeDspMeta.freq} &middot; {activeDspMeta.shortLabel}
          </span>
          {isAnyActive && (
            <span className="px-1.5 py-0.5 leading-none bg-moss/15 border border-moss/45 text-moss-bright text-[10px] uppercase tracking-wider rounded-xs hidden xl:inline">
              AMB MIX
            </span>
          )}
          <button
            type="button"
            disabled={isGuestLocked}
            onClick={toggleSignalShield}
            aria-pressed={!signalShield}
            title={
              isGuestLocked
                ? 'HOST LOCKED'
                : signalShield
                ? 'Threat Engine shielded — click to arm clickers, stalking & breaches'
                : 'Threat Engine armed — click to shield against jumpscares'
            }
            className={`inline-flex items-center gap-1.5 px-2 py-0.5 leading-none rounded-xs border text-[11px] uppercase tracking-wider transition-colors flex-shrink-0 disabled:opacity-50 disabled:cursor-not-allowed ${
              signalShield
                ? 'bg-qz-bg/60 border-moss-dim/60 text-moss hover:text-moss-bright hover:border-moss'
                : 'bg-blood/15 border-blood/60 text-bone hover:bg-blood/25'
            }`}
          >
            <span
              className={`w-1.5 h-1.5 rounded-full ${
                signalShield ? 'bg-moss-dim' : 'bg-blood animate-pulse'
              }`}
            />
            <span>{signalShield ? 'THREAT: SHIELDED' : 'THREAT: ARMED'}</span>
          </button>

          {!signalShield && threatLevel > 0 && (
            <div className="flex items-center gap-1.5 flex-shrink-0">
              <span
                className={`px-1.5 py-0.5 leading-none border text-[10px] uppercase tracking-wider rounded-xs tabular-nums ${
                  threatLevel >= 2
                    ? 'bg-blood/25 border-blood text-bone'
                    : 'bg-rust/15 border-rust/50 text-rust'
                }`}
              >
                SIGNAL {signalIntegrity}%
              </span>
              {threatLevel === 2 && (
                <button
                  onClick={onPurgeSignal}
                  className="px-2 py-0.5 leading-none bg-blood/35 hover:bg-blood/60 border border-blood text-bone text-[11px] uppercase tracking-wider rounded-xs transition-colors"
                  title="Purge signal intrusion"
                >
                  [PURGE]
                </button>
              )}
            </div>
          )}
        </div>

        {/* Right telemetry */}
        <div className="flex items-center gap-2.5 md:gap-3 flex-shrink-0">
          <button
            type="button"
            onClick={toggleCinemaMode}
            aria-pressed={cinemaMode}
            title="Toggle Cinema Mode (C)"
            className="hidden md:inline-flex px-2 py-0.5 leading-none rounded-xs border text-[11px] uppercase tracking-wider transition-all bg-qz-bg/50 border-moss-dim/50 text-bone/65 hover:text-bone hover:border-moss"
          >
            [C] CINEMA
          </button>
          <button
            type="button"
            onClick={toggleFlashlight}
            aria-pressed={flashlightOn}
            title="Toggle universal light (F)"
            className={`px-2 py-0.5 leading-none rounded-xs border text-[11px] uppercase tracking-wider transition-all ${
              flashlightOn
                ? 'bg-bone/15 border-bone/65 text-bone shadow-[0_0_8px_rgba(214,210,196,0.28)]'
                : 'bg-qz-bg/50 border-moss-dim/50 text-bone/65 hover:text-bone hover:border-moss'
            }`}
          >
            [F] LIGHT
          </button>
          <span className="text-bone/75 hidden md:inline tabular-nums whitespace-nowrap">
            {sectorWeatherLabel}
          </span>
          {inRoom && roomCode ? (
            (() => {
              const tone = getSyncTone(syncStatus.state);
              const isTapToSync = syncStatus.state === 'TAP_TO_SYNC';
              const shouldPulse = syncStatus.state !== 'LOCKED';
              const label = syncStatus.state.replace(/_/g, ' ');
              const showDrift =
                syncStatus.hasAnchor &&
                (syncStatus.state === 'LOCKED' || syncStatus.state === 'CORRECTING');
              return (
                <>
                  <span className="sr-only" aria-live="polite">
                    Room sync status: {label}
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      if (isTapToSync) {
                        unlockAudio();
                        void resyncNow();
                      } else {
                        onOpenSquad?.();
                      }
                    }}
                    title={
                      isTapToSync
                        ? 'Audio locked — click to unlock & resync playback'
                        : `Open Squad Panel (${label})`
                    }
                    className={`flex items-center gap-1.5 px-2 py-0.5 rounded-xs border transition-colors cursor-pointer ${tone.badge}`}
                  >
                    <span className="relative flex h-2 w-2 flex-shrink-0">
                      {shouldPulse && (
                        <span
                          className={`animate-ping motion-reduce:animate-none absolute inline-flex h-full w-full rounded-full opacity-65 ${tone.dot}`}
                        />
                      )}
                      <span
                        className={`relative inline-flex rounded-full h-2 w-2 ${tone.dot}`}
                      />
                    </span>
                    <span className="hidden sm:inline tabular-nums whitespace-nowrap">
                      ROOM {roomCode} &bull; {peers.length} LINKED &bull; {label}
                      {showDrift ? ` ±${Math.abs(syncStatus.driftMs)} MS` : ''}
                    </span>
                    <span className="sm:hidden tabular-nums whitespace-nowrap">{label}</span>
                  </button>
                </>
              );
            })()
          ) : (
            <div
              className={`flex items-center gap-1.5 ${
                isProximitySpoof ? 'text-blood font-semibold' : 'text-moss-bright'
              }`}
            >
              <span className="relative flex h-2 w-2">
                <span
                  className={`animate-ping absolute inline-flex h-full w-full rounded-full opacity-60 ${
                    isProximitySpoof ? 'bg-blood' : 'bg-moss'
                  }`}
                />
                <span
                  className={`relative inline-flex rounded-full h-2 w-2 ${
                    isProximitySpoof ? 'bg-blood' : 'bg-moss'
                  }`}
                />
              </span>
              <span className="tabular-nums whitespace-nowrap">
                {isProximitySpoof
                  ? `${Math.max(2, listenerCount + 1)} LINKED [PROXIMITY: 4m]`
                  : listenerCount <= 1
                  ? 'SOLO LINK'
                  : `${listenerCount} LINKED`}
              </span>
            </div>
          )}
          <span className="text-moss-dim">|</span>
          <ISTClock />
        </div>
      </header>

      {/* Minimal Floating Pill in Cinema Mode (Desktop) */}
      {cinemaMode && (
        <button
          type="button"
          onClick={toggleCinemaMode}
          title="Exit Cinema Mode (C or Esc)"
          className="hidden md:flex fixed top-2.5 right-4 z-50 px-2.5 py-1 bg-qz-surface/70 hover:bg-qz-surface/95 backdrop-blur-md border border-moss-dim/55 hover:border-moss rounded-xs font-mono text-[11px] tracking-wider uppercase text-bone/85 opacity-35 hover:opacity-100 transition-all duration-300"
        >
          EXIT CINEMA [C]
        </button>
      )}
    </>
  );
}
