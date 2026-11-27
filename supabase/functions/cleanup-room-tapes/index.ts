// Scheduled Supabase Edge Function (Deno runtime, service-role only)
// Phase 8 cleanup sweep:
// 1. Delete expired room_sessions rows.
// 2. Keep any Storage object in 'room-tapes' referenced by storagePath in a non-expired session queue.
// 3. Delete all remaining unreferenced Storage objects older than 24 hours.

declare const Deno: {
  env: { get(key: string): string | undefined };
  serve(handler: (req: Request) => Promise<Response> | Response): void;
};

interface StorageObjectEntry {
  name: string;
  id: string | null;
  created_at?: string | null;
  updated_at?: string | null;
}

interface SessionPayloadQueueItem {
  storagePath?: unknown;
}

interface ActiveSessionRow {
  payload?: {
    queue?: unknown;
  };
}

const BUCKET = 'room-tapes';
const MAX_UNREFERENCED_AGE_MS = 24 * 60 * 60 * 1000;

async function listPrefix(
  supabaseUrl: string,
  headers: HeadersInit,
  prefix: string
): Promise<StorageObjectEntry[]> {
  const all: StorageObjectEntry[] = [];
  let offset = 0;
  const limit = 1000;

  while (true) {
    const res = await fetch(`${supabaseUrl}/storage/v1/object/list/${BUCKET}`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        prefix,
        limit,
        offset,
        sortBy: { column: 'created_at', order: 'asc' },
      }),
    });
    if (!res.ok) {
      const msg = await res.text();
      throw new Error(`Storage list(${prefix}) failed: ${res.status} ${msg}`);
    }
    const batch = (await res.json()) as StorageObjectEntry[];
    all.push(...batch);
    if (batch.length < limit) break;
    offset += limit;
  }

  return all;
}

async function pruneExpiredSessionsAndCollectReferencedPaths(
  supabaseUrl: string,
  headers: HeadersInit,
  nowIso: string
): Promise<Set<string>> {
  // 1. Delete expired room sessions
  const delSessionsRes = await fetch(
    `${supabaseUrl}/rest/v1/room_sessions?expires_at=lt.${encodeURIComponent(nowIso)}`,
    {
      method: 'DELETE',
      headers,
    }
  );
  if (!delSessionsRes.ok) {
    const msg = await delSessionsRes.text();
    throw new Error(`Failed deleting expired room_sessions: ${delSessionsRes.status} ${msg}`);
  }

  // 2. Fetch non-expired session payloads (paginated via Range headers)
  const referenced = new Set<string>();
  const pageSize = 500;
  let start = 0;

  while (true) {
    const end = start + pageSize - 1;
    const res = await fetch(
      `${supabaseUrl}/rest/v1/room_sessions?select=payload&expires_at=gte.${encodeURIComponent(nowIso)}`,
      {
        method: 'GET',
        headers: {
          ...headers,
          Range: `${start}-${end}`,
        },
      }
    );
    if (!res.ok && res.status !== 206) {
      const msg = await res.text();
      throw new Error(`Failed reading active room_sessions: ${res.status} ${msg}`);
    }
    const rows = (await res.json()) as ActiveSessionRow[];
    for (const row of rows) {
      const queue = row?.payload?.queue;
      if (!Array.isArray(queue)) continue;
      for (const item of queue as SessionPayloadQueueItem[]) {
        if (item && typeof item.storagePath === 'string' && item.storagePath.trim().length > 0) {
          referenced.add(item.storagePath.trim());
        }
      }
    }
    if (rows.length < pageSize) break;
    start += pageSize;
  }

  return referenced;
}

Deno.serve(async () => {
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').replace(/\/+$/, '');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '';

  if (!supabaseUrl || !serviceKey) {
    return new Response(JSON.stringify({ error: 'Missing Supabase server credentials' }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }

  const headers: HeadersInit = {
    apikey: serviceKey,
    Authorization: `Bearer ${serviceKey}`,
    'Content-Type': 'application/json',
  };

  try {
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const cutoff = nowMs - MAX_UNREFERENCED_AGE_MS;

    const referencedPaths = await pruneExpiredSessionsAndCollectReferencedPaths(
      supabaseUrl,
      headers,
      nowIso
    );

    const topLevel = await listPrefix(supabaseUrl, headers, '');
    const stalePaths: string[] = [];
    let kept = 0;

    const checkObject = (fullPath: string, entry: StorageObjectEntry) => {
      if (referencedPaths.has(fullPath)) {
        kept += 1;
        return;
      }
      const stamp = entry.created_at || entry.updated_at;
      if (!stamp) return;
      const ts = Date.parse(stamp);
      if (Number.isFinite(ts) && ts < cutoff) {
        stalePaths.push(fullPath);
      }
    };

    for (const entry of topLevel) {
      if (entry.id === null && entry.name) {
        const children = await listPrefix(supabaseUrl, headers, entry.name);
        for (const obj of children) {
          if (obj.id === null || !obj.name) continue;
          checkObject(`${entry.name}/${obj.name}`, obj);
        }
      } else if (entry.id !== null && entry.name) {
        checkObject(entry.name, entry);
      }
    }

    let deleted = 0;
    const chunkSize = 100;
    for (let i = 0; i < stalePaths.length; i += chunkSize) {
      const batch = stalePaths.slice(i, i + chunkSize);
      const delRes = await fetch(`${supabaseUrl}/storage/v1/object/${BUCKET}`, {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ prefixes: batch }),
      });
      if (!delRes.ok) {
        const errText = await delRes.text();
        throw new Error(`Storage delete failed: ${delRes.status} ${errText}`);
      }
      deleted += batch.length;
    }

    return new Response(JSON.stringify({ ok: true, deleted, kept }), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    return new Response(JSON.stringify({ ok: false, error: message }), {
      status: 500,
      headers: { 'Content-Type': 'application/json' },
    });
  }
});
