import { useSyncExternalStore } from 'react';

export type SyncState =
  | 'SOLO'
  | 'CONNECTING'
  | 'SYNCING'
  | 'TAP_TO_SYNC'
  | 'CORRECTING'
  | 'LOCKED'
  | 'STANDBY'
  | 'OFFLINE';

export const VALID_SYNC_STATES = new Set<SyncState>([
  'SOLO',
  'CONNECTING',
  'SYNCING',
  'TAP_TO_SYNC',
  'CORRECTING',
  'LOCKED',
  'STANDBY',
  'OFFLINE',
]);

export interface SyncStatusInputs {
  inRoom: boolean;
  connectionStatus: 'idle' | 'joining' | 'connected' | 'error';
  channelState: string;
  online: boolean;
  hasSnapshot: boolean;
  clockSynced: boolean;
  isClockSyncing: boolean;
  isBuffering: boolean;
  tapToSyncPending: boolean;
  hasAnchor: boolean;
  anchorIsPlaying: boolean;
  isPlaying: boolean;
  currentTrackMatches: boolean;
  driftMs: number;
}

export function deriveSyncStatus(inputs: SyncStatusInputs): SyncState {
  if (
    !inputs.inRoom &&
    inputs.connectionStatus !== 'joining' &&
    inputs.connectionStatus !== 'error'
  ) {
    return 'SOLO';
  }

  if (
    !inputs.online ||
    inputs.connectionStatus === 'error' ||
    inputs.channelState === 'CLOSED' ||
    inputs.channelState === 'CHANNEL_ERROR' ||
    inputs.channelState === 'TIMED_OUT'
  ) {
    return 'OFFLINE';
  }

  if (inputs.tapToSyncPending) {
    return 'TAP_TO_SYNC';
  }

  if (inputs.connectionStatus === 'joining' || !inputs.clockSynced || !inputs.hasSnapshot) {
    return 'CONNECTING';
  }

  if (inputs.isBuffering || inputs.isClockSyncing) {
    return 'SYNCING';
  }

  if (!inputs.hasAnchor) {
    return 'STANDBY';
  }

  if (!inputs.anchorIsPlaying && !inputs.isPlaying && inputs.currentTrackMatches) {
    return 'LOCKED';
  }

  if (!inputs.anchorIsPlaying && !inputs.isPlaying) {
    return 'STANDBY';
  }

  if (!inputs.currentTrackMatches || Math.abs(inputs.driftMs) >= 100) {
    return 'CORRECTING';
  }

  return 'LOCKED';
}

export interface SyncStatusSnapshot {
  state: SyncState;
  driftMs: number;
  clockOffsetMs: number;
  rttMs: number;
  channelState: string;
  hostCallsign: string;
  hasAnchor: boolean;
}

const DEFAULT_SNAPSHOT: SyncStatusSnapshot = {
  state: 'SOLO',
  driftMs: 0,
  clockOffsetMs: 0,
  rttMs: 0,
  channelState: 'IDLE',
  hostCallsign: '',
  hasAnchor: false,
};

let currentSnapshot: SyncStatusSnapshot = DEFAULT_SNAPSHOT;
let pendingSnapshot: SyncStatusSnapshot | null = null;
let lastNotifyAt = 0;
let throttleTimer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();

function emitSnapshot(next: SyncStatusSnapshot) {
  currentSnapshot = next;
  lastNotifyAt = typeof performance !== 'undefined' ? performance.now() : Date.now();
  listeners.forEach((cb) => cb());
}

/**
 * Updates the sync status store and notifies subscribers at most 2 Hz,
 * and only when state changes, metadata changes, or drift moves by >= 20 ms.
 */
export function updateSyncStatusStore(next: SyncStatusSnapshot) {
  const prev = pendingSnapshot ?? currentSnapshot;
  const stateChanged = next.state !== currentSnapshot.state;
  const driftChanged = Math.abs(next.driftMs - currentSnapshot.driftMs) >= 20;
  const metaChanged =
    next.channelState !== currentSnapshot.channelState ||
    next.hostCallsign !== currentSnapshot.hostCallsign ||
    next.hasAnchor !== currentSnapshot.hasAnchor ||
    Math.abs(next.clockOffsetMs - currentSnapshot.clockOffsetMs) >= 25 ||
    Math.abs(next.rttMs - currentSnapshot.rttMs) >= 25;

  if (!stateChanged && !driftChanged && !metaChanged) {
    return;
  }

  if (
    prev.state === next.state &&
    prev.driftMs === next.driftMs &&
    prev.channelState === next.channelState &&
    prev.hostCallsign === next.hostCallsign &&
    prev.hasAnchor === next.hasAnchor &&
    prev.clockOffsetMs === next.clockOffsetMs &&
    prev.rttMs === next.rttMs
  ) {
    return;
  }

  const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const elapsed = now - lastNotifyAt;

  if (elapsed >= 500) {
    if (throttleTimer) {
      clearTimeout(throttleTimer);
      throttleTimer = null;
    }
    pendingSnapshot = null;
    emitSnapshot(next);
    return;
  }

  pendingSnapshot = next;
  if (!throttleTimer) {
    throttleTimer = setTimeout(() => {
      throttleTimer = null;
      if (pendingSnapshot) {
        const snap = pendingSnapshot;
        pendingSnapshot = null;
        emitSnapshot(snap);
      }
    }, Math.max(20, 500 - elapsed));
  }
}

export function resetSyncStatusStore() {
  if (throttleTimer) {
    clearTimeout(throttleTimer);
    throttleTimer = null;
  }
  pendingSnapshot = null;
  if (currentSnapshot.state !== 'SOLO' || currentSnapshot.channelState !== 'IDLE') {
    emitSnapshot(DEFAULT_SNAPSHOT);
  }
}

export function getSyncStatusSnapshot(): SyncStatusSnapshot {
  return currentSnapshot;
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getServerSnapshot(): SyncStatusSnapshot {
  return DEFAULT_SNAPSHOT;
}

export function useSyncStatus(): SyncStatusSnapshot {
  return useSyncExternalStore(subscribe, getSyncStatusSnapshot, getServerSnapshot);
}
