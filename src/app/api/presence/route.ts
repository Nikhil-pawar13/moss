import { NextResponse } from 'next/server';

const PRESENCE_KEY = 'moss:presence:active';
const TTL_MS = 35_000;

// --------------- In-memory fallback (local dev) ---------------
const memoryStore = new Map<string, number>();

function pruneMemory(now: number) {
  const cutoff = now - TTL_MS;
  for (const [key, ts] of memoryStore) {
    if (ts < cutoff) memoryStore.delete(key);
  }
}

// --------------- KV helpers (production) ---------------
async function getKV() {
  try {
    if (process.env.KV_REST_API_URL && process.env.KV_REST_API_TOKEN) {
      const { kv } = await import('@vercel/kv');
      return kv;
    }
  } catch {
    /* fallback to memory */
  }
  return null;
}

// POST - heartbeat / departure from each client
export async function POST(req: Request) {
  try {
    const { tabId, action } = await req.json();
    if (!tabId || typeof tabId !== 'string') {
      return NextResponse.json({ error: 'missing tabId' }, { status: 400 });
    }

    const now = Date.now();
    const cutoff = now - TTL_MS;
    const kv = await getKV();

    if (kv) {
      if (action === 'leave') {
        await kv.zrem(PRESENCE_KEY, tabId);
      } else {
        await kv.zadd(PRESENCE_KEY, { score: now, member: tabId });
      }
      await kv.zremrangebyscore(PRESENCE_KEY, 0, cutoff);
      const count = await kv.zcard(PRESENCE_KEY);
      return NextResponse.json({ ok: true, count: Math.max(1, count) });
    }

    if (action === 'leave') {
      memoryStore.delete(tabId);
    } else {
      memoryStore.set(tabId, now);
    }
    pruneMemory(now);
    return NextResponse.json({ ok: true, count: Math.max(1, memoryStore.size) });
  } catch {
    return NextResponse.json({ error: 'server error' }, { status: 500 });
  }
}

// GET - return active listener count
export async function GET() {
  try {
    const now = Date.now();
    const cutoff = now - TTL_MS;
    const kv = await getKV();

    if (kv) {
      await kv.zremrangebyscore(PRESENCE_KEY, 0, cutoff);
      const count = await kv.zcard(PRESENCE_KEY);
      return NextResponse.json({ count: Math.max(1, count) });
    }

    pruneMemory(now);
    return NextResponse.json({ count: Math.max(1, memoryStore.size) });
  } catch {
    return NextResponse.json({ count: 1 });
  }
}
