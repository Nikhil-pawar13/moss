import type { SupabaseClient } from '@supabase/supabase-js';

export type MossSupabaseClient = SupabaseClient;

const SUPABASE_URL = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? '').trim().replace(/\/+$/, '');
const SUPABASE_CLIENT_KEY = (
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ??
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ??
  ''
).trim();

export const ROOMS_OFFLINE_LABEL = 'ROOMS OFFLINE // SUPABASE NOT CONFIGURED';

export const isSupabaseConfigured: boolean = Boolean(SUPABASE_URL && SUPABASE_CLIENT_KEY);

export function getSupabasePublicUrlBase(): string {
  return SUPABASE_URL;
}

let cachedClient: SupabaseClient | null = null;
let clientPromise: Promise<SupabaseClient | null> | null = null;

/**
 * Lazily imports @supabase/supabase-js only when rooms are actively used.
 * Returns null cleanly when Supabase env vars are absent so solo mode costs nothing.
 */
export async function getSupabase(): Promise<SupabaseClient | null> {
  if (!isSupabaseConfigured || typeof window === 'undefined') {
    return null;
  }
  if (cachedClient) {
    return cachedClient;
  }
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js')
      .then(({ createClient }) => {
        cachedClient = createClient(SUPABASE_URL, SUPABASE_CLIENT_KEY, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
          },
          realtime: {
            params: {
              eventsPerSecond: 20,
            },
          },
        });
        return cachedClient;
      })
      .catch((err) => {
        clientPromise = null;
        console.error('Failed to load Supabase client:', err);
        return null;
      });
  }
  return clientPromise;
}

/**
 * Ensures an authenticated anonymous session (or existing session) exists before Storage uploads.
 */
export async function ensureAnonSession(): Promise<{ userId: string } | null> {
  const supabase = await getSupabase();
  if (!supabase) return null;

  const { data: sessionData } = await supabase.auth.getSession();
  const existingUserId = sessionData.session?.user?.id;
  if (existingUserId) {
    return { userId: existingUserId };
  }

  const { data, error } = await supabase.auth.signInAnonymously();
  if (error || !data.user) {
    throw new Error(error?.message || 'Anonymous authentication failed.');
  }
  return { userId: data.user.id };
}
