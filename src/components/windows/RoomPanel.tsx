'use client';

import React, { useEffect, useMemo, useState } from 'react';
import { MAX_PEERS, normalizeRoomCode, useRoom } from '@/context/RoomContext';
import { useEnvironment } from '@/context/EnvironmentContext';
import { usePlayer } from '@/context/PlayerContext';
import { MAX_SESSION_BYTES, MAX_SESSION_TRACKS } from '@/lib/roomStorage';
import {
  buildSavedQueueFromTracks,
  computeDaysUntilExpiry,
  formatRelativeAgo,
} from '@/lib/roomSessions';
import { useSyncStatus, type SyncState } from '@/lib/syncStatus';

function syncDotClass(state: SyncState): string {
  if (state === 'LOCKED' || state === 'STANDBY') return 'bg-moss-bright';
  if (state === 'OFFLINE') return 'bg-red-500';
  return 'bg-amber-400';
}

function syncTextClass(state: SyncState): string {
  if (state === 'LOCKED' || state === 'STANDBY') return 'text-moss-bright';
  if (state === 'OFFLINE') return 'text-red-400';
  return 'text-amber-300';
}

export function RoomContent() {
  const {
    isConfigured,
    offlineLabel,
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
    activityLog,
    remotePeersRef,
    peerSyncReports,
    resyncNow,
    createRoom,
    joinRoom,
    leaveRoom,
    clearRoomError,
  } = useRoom();
  const { flashlightOn } = useEnvironment();
  const { tracks, unlockAudio } = usePlayer();
  const syncStatus = useSyncStatus();

  const [draftCallsign, setDraftCallsign] = useState(callsign);
  const [editingCallsign, setEditingCallsign] = useState(false);
  const [draftSessionName, setDraftSessionName] = useState(sessionName);
  const [editingSessionName, setEditingSessionName] = useState(false);
  const [confirmForget, setConfirmForget] = useState(false);
  const [joinCodeInput, setJoinCodeInput] = useState('');
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [sharedInvite, setSharedInvite] = useState(false);
  const [peerFlashMap, setPeerFlashMap] = useState<Record<string, boolean>>({});

  const queueUsage = useMemo(() => {
    const savedItems = buildSavedQueueFromTracks(tracks);
    const usedBytes = savedItems.reduce((acc, item) => acc + (item.sizeBytes || 0), 0);
    return {
      count: savedItems.length,
      usedMb: Math.round(usedBytes / (1024 * 1024)),
      capMb: Math.round(MAX_SESSION_BYTES / (1024 * 1024)),
    };
  }, [tracks]);

  useEffect(() => {
    if (!inRoom) return;
    const syncFlashDots = () => {
      const next: Record<string, boolean> = {};
      const now = performance.now();
      remotePeersRef.current.forEach((rp, id) => {
        if (rp.flashlightOn && now - rp.updatedAt < 1500) {
          next[id] = true;
        }
      });
      setPeerFlashMap(next);
    };
    const initTimer = setTimeout(syncFlashDots, 0);
    const interval = setInterval(syncFlashDots, 450);
    return () => {
      clearTimeout(initTimer);
      clearInterval(interval);
    };
  }, [inRoom, remotePeersRef]);

  const displayedCallsign = editingCallsign ? draftCallsign : callsign;
  const displayedSessionName = editingSessionName ? draftSessionName : sessionName;

  const commitCallsign = () => {
    setEditingCallsign(false);
    if (draftCallsign.trim() && draftCallsign.trim() !== callsign) {
      setCallsign(draftCallsign);
    } else {
      setDraftCallsign(callsign);
    }
  };

  const commitSessionName = () => {
    setEditingSessionName(false);
    if (draftSessionName.trim() && draftSessionName.trim() !== sessionName) {
      setSessionName(draftSessionName);
    } else {
      setDraftSessionName(sessionName);
    }
  };

  const handleStartSession = async () => {
    unlockAudio();
    if (editingCallsign && draftCallsign.trim()) {
      setCallsign(draftCallsign);
      setEditingCallsign(false);
    }
    clearRoomError();
    await createRoom();
  };

  const handleConnectCode = async (e: React.FormEvent) => {
    e.preventDefault();
    unlockAudio();
    if (editingCallsign && draftCallsign.trim()) {
      setCallsign(draftCallsign);
      setEditingCallsign(false);
    }
    clearRoomError();
    const formatted = normalizeRoomCode(joinCodeInput);
    await joinRoom(formatted || joinCodeInput);
  };

  const getInviteUrl = () =>
    roomCode && typeof window !== 'undefined'
      ? `${window.location.origin}/?room=${roomCode}`
      : '';

  const handleCopyInvite = async () => {
    const inviteUrl = getInviteUrl();
    if (!inviteUrl) return;
    try {
      await navigator.clipboard.writeText(inviteUrl);
      setCopiedInvite(true);
      setTimeout(() => setCopiedInvite(false), 1800);
    } catch {}
  };

  const handleShareInvite = async () => {
    const inviteUrl = getInviteUrl();
    if (!inviteUrl || !roomCode) return;
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `MOSS // ROOM ${roomCode}`,
          text: "You've been invited to a shared listening room. Open the link to lock signal.",
          url: inviteUrl,
        });
        setSharedInvite(true);
        setTimeout(() => setSharedInvite(false), 1800);
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return;
      }
    }
    await handleCopyInvite();
  };

  if (!inRoom) {
    const busy = status === 'joining';
    return (
      <div className="space-y-3 font-mono">
        {!isConfigured && (
          <div className="border border-amber-500/45 bg-amber-500/10 px-2.5 py-2 text-[10px] tracking-wider text-amber-300">
            {offlineLabel}
          </div>
        )}

        <div>
          <label
            htmlFor="squad-callsign"
            className="block text-[9px] tracking-[0.16em] text-moss-dim mb-1"
          >
            CALLSIGN (MAX 16)
          </label>
          <div className="flex gap-1.5">
            <input
              id="squad-callsign"
              type="text"
              maxLength={16}
              value={displayedCallsign}
              onFocus={() => {
                setDraftCallsign(callsign);
                setEditingCallsign(true);
              }}
              onChange={(e) => {
                setEditingCallsign(true);
                setDraftCallsign(e.target.value);
              }}
              onBlur={commitCallsign}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  commitCallsign();
                }
              }}
              className="flex-1 bg-black/50 border border-moss-dim/55 px-2 py-1 text-[11px] text-bone focus:outline-none focus:border-moss"
              placeholder="RUNNER-01"
            />
          </div>
        </div>

        <button
          type="button"
          disabled={!isConfigured || busy}
          onClick={handleStartSession}
          className="w-full border border-moss/75 bg-moss/20 px-2.5 py-1.5 text-[10px] tracking-wider text-moss-bright hover:bg-moss/30 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
        >
          {busy ? 'ESTABLISHING LINK...' : '[+ START SHARED SESSION]'}
        </button>

        <form onSubmit={handleConnectCode} className="space-y-1.5 pt-1 border-t border-moss-dim/30">
          <label
            htmlFor="squad-join-code"
            className="block text-[9px] tracking-[0.16em] text-moss-dim"
          >
            JOIN BY FREQUENCY CODE
          </label>
          <div className="flex gap-1.5">
            <input
              id="squad-join-code"
              type="text"
              maxLength={9}
              value={joinCodeInput}
              onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
              placeholder="QZ-XXXXXX"
              disabled={!isConfigured || busy}
              className="flex-1 bg-black/50 border border-moss-dim/55 px-2 py-1 text-[11px] text-bone uppercase focus:outline-none focus:border-moss disabled:opacity-40"
            />
            <button
              type="submit"
              disabled={!isConfigured || busy || !joinCodeInput.trim()}
              className="border border-moss-dim/75 bg-black/40 px-2.5 py-1 text-[10px] tracking-wider text-bone hover:border-moss hover:text-moss-bright disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
            >
              [CONNECT]
            </button>
          </div>
        </form>

        {errorMessage && (
          <div className="border border-rust/65 bg-rust/15 px-2 py-1.5 text-[10px] text-rust-bright flex items-center justify-between gap-2">
            <span>{errorMessage}</span>
            <button
              type="button"
              onClick={clearRoomError}
              className="text-[9px] underline cursor-pointer"
            >
              DISMISS
            </button>
          </div>
        )}

        {recentRooms.length > 0 && (
          <div className="space-y-1.5 pt-2 border-t border-moss-dim/30">
            <div className="text-[9px] tracking-[0.16em] text-moss-dim">RECENT ROOMS</div>
            <div className="space-y-1 max-h-36 overflow-y-auto pr-0.5">
              {recentRooms.map((entry) => (
                <div
                  key={entry.code}
                  className="flex items-center justify-between gap-1.5 border border-moss-dim/30 bg-black/35 px-2 py-1.5 text-[10px]"
                >
                  <div className="min-w-0">
                    <div className="truncate text-bone">{entry.name}</div>
                    <div className="text-[9px] text-moss-dim">
                      {entry.code} &bull; {formatRelativeAgo(entry.lastSeen)}
                    </div>
                  </div>
                  <div className="flex items-center gap-1 flex-shrink-0">
                    <button
                      type="button"
                      disabled={!isConfigured || busy}
                      onClick={() => {
                        unlockAudio();
                        clearRoomError();
                        void joinRoom(entry.code);
                      }}
                      className="border border-moss/60 bg-moss/15 px-1.5 py-0.5 text-[9px] text-moss-bright hover:bg-moss/25 disabled:opacity-40 cursor-pointer"
                    >
                      [RESUME]
                    </button>
                    <button
                      type="button"
                      onClick={() => removeRecentRoomEntry(entry.code)}
                      className="px-1 py-0.5 text-[10px] text-bone/60 hover:text-rust cursor-pointer"
                      aria-label={`Remove ${entry.code}`}
                    >
                      ×
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-3 font-mono">
      {pendingResumeSession && (
        <div className="border border-amber-400/60 bg-amber-500/10 px-2.5 py-2 space-y-2">
          <div className="text-[10px] text-amber-300 leading-snug">
            {`SAVED SESSION FOUND // ${pendingResumeSession.name} // ${pendingResumeSession.payload.queue.length} TAPES // LAST ACTIVE ${formatRelativeAgo(pendingResumeSession.updatedAt)} // EXPIRES IN ${computeDaysUntilExpiry(pendingResumeSession.expiresAt)}D`}
          </div>
          <div className="flex flex-col gap-1.5">
            <button
              type="button"
              disabled={isResolvingResume}
              onClick={() => {
                unlockAudio();
                void resumeSavedSession();
              }}
              className="w-full border border-moss bg-moss/25 px-2 py-1 text-[10px] text-moss-bright hover:bg-moss/35 disabled:opacity-50 cursor-pointer"
            >
              {isResolvingResume ? 'VERIFYING...' : '[RESUME SESSION]'}
            </button>
            <button
              type="button"
              disabled={isResolvingResume}
              onClick={() => {
                unlockAudio();
                void startFreshSession();
              }}
              className="w-full border border-rust/65 bg-black/40 px-2 py-1 text-[10px] text-rust-bright hover:bg-rust/20 disabled:opacity-50 cursor-pointer"
            >
              [START FRESH // OVERWRITES SAVE]
            </button>
          </div>
        </div>
      )}

      {/* Room header + Copy & Share Invite */}
      <div className="border border-moss/45 bg-moss/10 px-2.5 py-2 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <div>
            <div className="text-[9px] tracking-[0.16em] text-moss-dim">ACTIVE FREQUENCY</div>
            <div className="text-xs font-bold tracking-widest text-moss-bright">
              ROOM {roomCode}
            </div>
          </div>
          <div className="flex items-center gap-1.5 flex-shrink-0">
            <button
              type="button"
              onClick={handleCopyInvite}
              className="border border-moss/65 bg-black/50 px-2 py-1 text-[9px] tracking-wider text-bone hover:border-moss hover:text-moss-bright transition-colors cursor-pointer"
            >
              {copiedInvite ? '[COPIED LINK]' : '[COPY INVITE LINK]'}
            </button>
            <button
              type="button"
              onClick={handleShareInvite}
              className="border border-amber-400/65 bg-amber-500/15 px-2 py-1 text-[9px] tracking-wider text-amber-300 hover:bg-amber-500/25 transition-colors cursor-pointer"
            >
              {sharedInvite ? '[SHARED]' : '[SHARE INVITE]'}
            </button>
          </div>
        </div>
      </div>

      {/* Saved Session Name, Expiry & Quota */}
      <div className="border border-moss-dim/35 bg-black/35 px-2.5 py-2 space-y-1.5">
        <div className="flex items-center justify-between text-[9px] tracking-[0.14em] text-moss-dim">
          <span>SESSION ARCHIVE</span>
          <span className={sessionRev > 0 ? 'text-moss-bright' : 'text-moss-dim'}>
            {sessionRev > 0
              ? `SAVED // EXPIRES IN ${computeDaysUntilExpiry(sessionExpiresAt)}D`
              : 'NOT SAVED YET'}
          </span>
        </div>

        {isHost ? (
          <input
            type="text"
            maxLength={24}
            value={displayedSessionName}
            onFocus={() => {
              setDraftSessionName(sessionName);
              setEditingSessionName(true);
            }}
            onChange={(e) => {
              setEditingSessionName(true);
              setDraftSessionName(e.target.value);
            }}
            onBlur={commitSessionName}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                commitSessionName();
              }
            }}
            aria-label="Session name"
            className="w-full bg-black/50 border border-moss-dim/55 px-2 py-1 text-[11px] text-bone focus:outline-none focus:border-moss"
          />
        ) : (
          <div className="text-[11px] text-bone truncate px-1">{sessionName}</div>
        )}

        <div className="flex items-center justify-between text-[9px] text-moss-dim pt-0.5">
          <span className="tabular-nums">
            {queueUsage.count} / {MAX_SESSION_TRACKS} TAPES &middot; {queueUsage.usedMb} /{' '}
            {queueUsage.capMb} MB
          </span>
          {isHost && sessionRev > 0 && (
            confirmForget ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmForget(false);
                    void forgetSavedSession();
                  }}
                  className="text-rust-bright underline cursor-pointer"
                >
                  [CONFIRM]
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmForget(false)}
                  className="text-bone/70 underline cursor-pointer"
                >
                  [CANCEL]
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmForget(true)}
                className="text-rust hover:text-rust-bright underline cursor-pointer"
              >
                [FORGET THIS SESSION]
              </button>
            )
          )}
        </div>
      </div>

      {/* Host Lock control */}
      <div className="flex items-center justify-between border border-moss-dim/35 bg-black/35 px-2.5 py-1.5">
        <div>
          <div className="text-[10px] text-bone tracking-wider">HOST LOCK</div>
          <div className="text-[9px] text-moss-dim">
            {isHost ? 'Lock guest playback & mix edits' : 'Only host can toggle lock'}
          </div>
        </div>
        {isHost ? (
          <button
            type="button"
            onClick={toggleHostLock}
            className={`px-2 py-0.5 text-[10px] border transition-colors cursor-pointer ${
              hostLocked
                ? 'border-amber-400 bg-amber-500/20 text-amber-300'
                : 'border-moss-dim/60 text-bone/75 hover:border-moss'
            }`}
          >
            HOST LOCK [{hostLocked ? 'ON' : 'OFF'}]
          </button>
        ) : (
          <span
            className={`px-2 py-0.5 text-[10px] border ${
              hostLocked
                ? 'border-amber-400/60 bg-amber-500/15 text-amber-300'
                : 'border-moss-dim/40 text-moss-dim'
            }`}
          >
            HOST LOCK [{hostLocked ? 'ON' : 'OFF'}]
          </span>
        )}
      </div>

      {/* Signal / Sync telemetry */}
      <div className="border border-moss-dim/35 bg-black/35 px-2.5 py-2 space-y-1.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <span className={`h-2 w-2 rounded-full ${syncDotClass(syncStatus.state)}`} />
            <span className="text-[9px] tracking-[0.16em] text-moss-dim">SIGNAL //</span>
            <span className={`text-[10px] font-semibold ${syncTextClass(syncStatus.state)}`}>
              {syncStatus.state.replace(/_/g, ' ')}
            </span>
          </div>
          <button
            type="button"
            onClick={() => {
              unlockAudio();
              void resyncNow();
            }}
            className="border border-moss/60 bg-moss/15 px-2 py-0.5 text-[9px] text-moss-bright hover:bg-moss/25 transition-colors cursor-pointer"
          >
            [RESYNC NOW]
          </button>
        </div>

        <div className="grid grid-cols-2 gap-x-2 gap-y-0.5 text-[9px] tabular-nums text-bone/75">
          <div>
            DRIFT: {syncStatus.driftMs >= 0 ? '+' : ''}
            {syncStatus.driftMs} MS
          </div>
          <div>
            OFFSET: {syncStatus.clockOffsetMs >= 0 ? '+' : ''}
            {syncStatus.clockOffsetMs} MS
          </div>
          <div>RTT: {syncStatus.rttMs} MS</div>
          <div>CH: {syncStatus.channelState}</div>
          <div className="col-span-2 truncate">
            HOST: {syncStatus.hostCallsign || 'NONE'}
          </div>
        </div>
      </div>

      {/* Roster */}
      <div>
        <div className="flex items-center justify-between text-[9px] tracking-[0.16em] text-moss-dim mb-1.5">
          <span>SQUAD ROSTER</span>
          <span>
            {peers.length}/{MAX_PEERS} LINKED
          </span>
        </div>
        <div className="space-y-1 max-h-32 overflow-y-auto pr-0.5">
          {peers.map((peer) => {
            const self = peer.peerId === peerId;
            const peerIsHost = peer.peerId === hostPeerId;
            const flashActive = self ? flashlightOn : Boolean(peerFlashMap[peer.peerId]);
            const peerSync: SyncState = self
              ? syncStatus.state
              : peerSyncReports[peer.peerId]?.state || 'CONNECTING';
            return (
              <div
                key={peer.peerId}
                className="flex items-center justify-between border border-moss-dim/25 bg-black/35 px-2 py-1 text-[10px]"
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <span
                    className="h-2 w-2 rounded-full flex-shrink-0"
                    style={{
                      backgroundColor: flashActive ? '#e89c46' : peer.color,
                      boxShadow: flashActive ? '0 0 6px #e89c46' : undefined,
                      opacity: flashActive ? 1 : 0.45,
                    }}
                    title={flashActive ? 'Flashlight ON' : 'Flashlight OFF'}
                  />
                  <span className="truncate text-bone">{peer.callsign}</span>
                  {self && <span className="text-[9px] text-moss-dim">(YOU)</span>}
                </div>
                <div className="flex items-center gap-1.5 flex-shrink-0">
                  <span className="inline-flex items-center gap-1 text-[8px] text-bone/75">
                    <span className={`h-1.5 w-1.5 rounded-full ${syncDotClass(peerSync)}`} />
                    <span className={syncTextClass(peerSync)}>
                      {peerSync.replace(/_/g, ' ')}
                    </span>
                  </span>
                  {flashActive && (
                    <span className="text-[8px] tracking-wider text-amber-300">BEAM</span>
                  )}
                  {peerIsHost && (
                    <span className="border border-moss/60 bg-moss/15 px-1 py-px text-[8px] tracking-wider text-moss-bright">
                      [HOST]
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* Recent Activity Log (max 5) */}
      <div>
        <div className="text-[9px] tracking-[0.16em] text-moss-dim mb-1">
          RECENT SIGNALS
        </div>
        <div className="border border-moss-dim/25 bg-black/40 p-1.5 space-y-1 min-h-[54px]">
          {activityLog.length === 0 ? (
            <div className="text-[9px] text-moss-dim/70">AWAITING SQUAD TELEMETRY...</div>
          ) : (
            activityLog.slice(0, 5).map((entry) => (
              <div key={entry.id} className="text-[9px] text-bone/80 truncate">
                &gt; {entry.text}
              </div>
            ))
          )}
        </div>
      </div>

      {/* Leave Room */}
      <button
        type="button"
        onClick={() => void leaveRoom()}
        className="w-full border border-rust/65 bg-rust/15 px-2.5 py-1.5 text-[10px] tracking-wider text-rust-bright hover:bg-rust/25 transition-colors cursor-pointer"
      >
        [LEAVE ROOM]
      </button>
    </div>
  );
}
