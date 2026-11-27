const TIME_ENDPOINT = '/api/time';
const SAMPLE_COUNT = 5;
const RESYNC_INTERVAL_MS = 60_000;

let clockOffsetMs = 0;
let lastRttMs = 0;
let synced = false;
let syncInFlight: Promise<void> | null = null;

function getDevSkewMs(): number {
  if (process.env.NODE_ENV === 'production' || typeof window === 'undefined') {
    return 0;
  }
  try {
    const raw = new URLSearchParams(window.location.search).get('skew');
    if (!raw) return 0;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return 0;
    return Math.max(-3_600_000, Math.min(3_600_000, parsed));
  } catch {
    return 0;
  }
}

function getRawClientEpochMs(): number {
  const base =
    typeof performance !== 'undefined' && typeof performance.timeOrigin === 'number'
      ? performance.timeOrigin + performance.now()
      : Date.now();
  return base + getDevSkewMs();
}

/**
 * Returns the synchronized room timestamp in epoch milliseconds.
 * Always use this instead of raw Date.now() for room anchors, joinedAt, and threat timing.
 */
export function roomNow(): number {
  return getRawClientEpochMs() + clockOffsetMs;
}

export function getRoomClockState(): {
  offsetMs: number;
  lastRttMs: number;
  synced: boolean;
  syncing: boolean;
  devSkewMs: number;
} {
  return {
    offsetMs: clockOffsetMs,
    lastRttMs,
    synced,
    syncing: Boolean(syncInFlight),
    devSkewMs: getDevSkewMs(),
  };
}

/**
 * Samples /api/time 5 times and selects the lowest-RTT exchange:
 * offset = serverNow + rtt / 2 - clientMidpoint
 */
export async function syncRoomClock(): Promise<void> {
  if (typeof window === 'undefined') return;
  if (syncInFlight) return syncInFlight;

  syncInFlight = (async () => {
    let bestRtt = Number.POSITIVE_INFINITY;
    let bestOffset = clockOffsetMs;
    let gotAny = false;

    for (let i = 0; i < SAMPLE_COUNT; i++) {
      try {
        const skew = getDevSkewMs();
        const origin =
          typeof performance !== 'undefined' && typeof performance.timeOrigin === 'number'
            ? performance.timeOrigin
            : Date.now() - (typeof performance !== 'undefined' ? performance.now() : 0);

        const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
        const res = await fetch(TIME_ENDPOINT, { cache: 'no-store' });
        const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();

        if (!res.ok) continue;
        const json = (await res.json()) as { now?: unknown };
        if (typeof json.now !== 'number' || !Number.isFinite(json.now)) continue;

        const rtt = Math.max(0, t1 - t0);
        const clientMidpoint = origin + (t0 + t1) * 0.5 + skew;
        const offset = json.now + rtt * 0.5 - clientMidpoint;

        if (rtt < bestRtt) {
          bestRtt = rtt;
          bestOffset = offset;
          gotAny = true;
        }
      } catch {
        // Skip failed sample cleanly
      }
    }

    if (gotAny) {
      clockOffsetMs = bestOffset;
      lastRttMs = bestRtt;
      synced = true;
    }
  })().finally(() => {
    syncInFlight = null;
  });

  return syncInFlight;
}

/**
 * Starts room-only periodic (60s) and tab-visible clock resynchronization.
 * Returns a cleanup callback so solo mode incurs zero /api/time traffic.
 */
export function startRoomClockSync(): { initialSync: Promise<void>; stop: () => void } {
  if (typeof window === 'undefined') {
    return { initialSync: Promise.resolve(), stop: () => {} };
  }

  const initialSync = syncRoomClock();
  const intervalId = setInterval(() => {
    if (!document.hidden) {
      void syncRoomClock();
    }
  }, RESYNC_INTERVAL_MS);

  const onVisibility = () => {
    if (!document.hidden) {
      void syncRoomClock();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);

  return {
    initialSync,
    stop: () => {
      clearInterval(intervalId);
      document.removeEventListener('visibilitychange', onVisibility);
    },
  };
}
