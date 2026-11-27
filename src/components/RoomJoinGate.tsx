'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { normalizeRoomCode, useRoom } from '@/context/RoomContext';
import { usePlayer } from '@/context/PlayerContext';
import { computeDaysUntilExpiry, formatRelativeAgo } from '@/lib/roomSessions';
import MossMark from '@/components/MossMark';

interface RoomJoinGateProps {
  ready: boolean;
}

export default function RoomJoinGate({ ready }: RoomJoinGateProps) {
  const {
    isConfigured,
    inRoom,
    roomCode,
    status,
    errorMessage,
    callsign,
    setCallsign,
    joinRoom,
    clearRoomError,
    pendingResumeSession,
    isResolvingResume,
    resumeSavedSession,
    startFreshSession,
  } = useRoom();
  const { unlockAudio } = usePlayer();

  const [urlRoomCode, setUrlRoomCode] = useState<string | null>(null);
  const [dismissed, setDismissed] = useState(false);
  const [draftCallsign, setDraftCallsign] = useState(callsign);
  const [hasEditedCallsign, setHasEditedCallsign] = useState(false);

  useEffect(() => {
    if (!ready || !isConfigured) return;
    let cancelled = false;
    try {
      const param = new URLSearchParams(window.location.search).get('room');
      const valid = param ? normalizeRoomCode(param) : null;
      if (valid) {
        queueMicrotask(() => {
          if (!cancelled) setUrlRoomCode(valid);
        });
      }
    } catch {}
    return () => {
      cancelled = true;
    };
  }, [ready, isConfigured]);

  const effectiveCallsign = useMemo(
    () => (hasEditedCallsign ? draftCallsign : callsign),
    [hasEditedCallsign, draftCallsign, callsign]
  );

  if (!ready || !isConfigured) {
    return null;
  }

  // Show saved session resume modal cleanly whenever an empty joined room has a saved session
  if (inRoom && pendingResumeSession) {
    const daysLeft = computeDaysUntilExpiry(pendingResumeSession.expiresAt);
    const ago = formatRelativeAgo(pendingResumeSession.updatedAt);
    const tapeCount = pendingResumeSession.payload.queue.length;
    return (
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="room-resume-gate-title"
      >
        <div className="moss-panel w-full max-w-md border border-amber-400/60 bg-slate-950/95 p-5 shadow-2xl font-mono">
          <div className="flex items-center justify-between border-b border-moss-dim/35 pb-2.5 mb-3">
            <span className="flex items-center gap-2 text-[10px] tracking-[0.2em] text-amber-400">
              <MossMark size={16} />
              <span>ARCHIVE RECOVERY // {pendingResumeSession.roomCode}</span>
            </span>
            <span className="h-2 w-2 rounded-full bg-amber-400 animate-pulse" />
          </div>

          <h2 id="room-resume-gate-title" className="text-xs tracking-wider text-bone mb-2">
            {`SAVED SESSION FOUND // ${pendingResumeSession.name} // ${tapeCount} TAPES // LAST ACTIVE ${ago} // EXPIRES IN ${daysLeft}D`}
          </h2>
          <p className="text-[11px] text-moss-dim leading-relaxed mb-4">
            Room is currently empty. Resume saved tapes and mix paused at the last checkpoint, or
            start a clean session.
          </p>

          <div className="flex flex-col gap-2">
            <button
              type="button"
              disabled={isResolvingResume}
              onClick={async () => {
                unlockAudio();
                await resumeSavedSession();
                setDismissed(true);
              }}
              className="w-full border border-moss bg-moss/25 px-3 py-2 text-[11px] tracking-wider text-moss-bright hover:bg-moss/35 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isResolvingResume ? 'VERIFYING ROOM TAPES...' : '[RESUME SESSION]'}
            </button>
            <button
              type="button"
              disabled={isResolvingResume}
              onClick={async () => {
                unlockAudio();
                await startFreshSession();
                setDismissed(true);
              }}
              className="w-full border border-rust/65 bg-black/45 px-3 py-2 text-[11px] tracking-wider text-rust-bright hover:bg-rust/20 disabled:opacity-50 transition-colors cursor-pointer"
            >
              [START FRESH // OVERWRITES SAVE]
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (dismissed || !urlRoomCode) {
    return null;
  }

  if (inRoom && roomCode === urlRoomCode) {
    return null;
  }

  const isJoining = status === 'joining';
  const isOffline = errorMessage?.includes('OFFLINE') ?? false;
  const isFull = errorMessage === 'ROOM FULL';

  const handleStaySolo = () => {
    setDismissed(true);
    clearRoomError();
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('room');
      window.history.replaceState({}, '', url.toString());
    } catch {}
  };

  const handleJoin = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio();
    if (effectiveCallsign.trim()) {
      setCallsign(effectiveCallsign);
    }
    const ok = await joinRoom(urlRoomCode);
    if (ok) {
      setDismissed(true);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="room-join-gate-title"
    >
      <div className="moss-panel w-full max-w-md border border-moss/60 bg-slate-950/95 p-5 shadow-2xl">
        <div className="flex items-center justify-between border-b border-moss-dim/35 pb-2.5 mb-3">
          <span className="flex items-center gap-2 text-[10px] font-mono tracking-[0.2em] text-amber-400">
            <MossMark size={16} />
            <span>QUARANTINE UPLINK</span>
          </span>
          <span className="h-2 w-2 rounded-full bg-moss-bright animate-pulse" />
        </div>

        <h2
          id="room-join-gate-title"
          className="font-mono text-sm tracking-wider text-bone mb-1"
        >
          INCOMING FREQUENCY DETECTED // ROOM {urlRoomCode}
        </h2>
        <p className="text-[11px] font-mono text-moss-dim leading-relaxed mb-4">
          Tune into the shared tape feed, live DSP/rain mix, and squad flashlight beams.
        </p>

        <form onSubmit={handleJoin} className="space-y-3">
          <div>
            <label
              htmlFor="gate-callsign"
              className="block text-[10px] font-mono tracking-[0.16em] text-moss-dim mb-1"
            >
              RUNNER CALLSIGN
            </label>
            <input
              id="gate-callsign"
              type="text"
              maxLength={16}
              value={effectiveCallsign}
              onChange={(e) => {
                setHasEditedCallsign(true);
                setDraftCallsign(e.target.value);
              }}
              placeholder="RUNNER-01"
              disabled={isJoining}
              className="w-full bg-black/55 border border-moss-dim/55 px-2.5 py-1.5 text-xs font-mono text-bone focus:outline-none focus:border-moss"
            />
          </div>

          {errorMessage && (
            <div className="border border-rust/70 bg-rust/15 px-2.5 py-2 text-[11px] font-mono text-rust-bright">
              {isFull
                ? 'ROOM FULL // MAX 6 LISTENERS REACHED'
                : isOffline
                  ? 'ROOMS OFFLINE // SUPABASE UNAVAILABLE'
                  : errorMessage}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2 pt-1">
            <button
              type="submit"
              disabled={isJoining}
              className="flex-1 border border-moss bg-moss/25 px-3 py-2 text-[11px] font-mono tracking-wider text-moss-bright hover:bg-moss/35 disabled:opacity-50 transition-colors cursor-pointer"
            >
              {isJoining ? 'LOCKING SIGNAL...' : '[LOCK SIGNAL & JOIN ROOM]'}
            </button>
            <button
              type="button"
              onClick={handleStaySolo}
              className="border border-moss-dim/55 bg-black/40 px-3 py-2 text-[11px] font-mono tracking-wider text-bone/75 hover:text-bone hover:border-moss-dim transition-colors cursor-pointer"
            >
              [STAY SOLO]
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
