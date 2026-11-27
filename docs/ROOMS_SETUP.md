# MOSS Shared Listening Rooms — Manual Supabase Setup

Solo mode works with zero configuration. When Supabase env vars are missing, rooms show `ROOMS OFFLINE // SUPABASE NOT CONFIGURED`.

## 1. Environment Variables
Add these values to `.env.local` (for local dev) and Vercel Project Settings -> Environment Variables (never commit secrets or service-role keys to client code):

- `NEXT_PUBLIC_SUPABASE_URL` — Project URL (`https://<project-ref>.supabase.co`)
- `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (or `NEXT_PUBLIC_SUPABASE_ANON_KEY`) — Project publishable / `anon` client key

## 2. Enable Anonymous Sign-Ins
In Supabase Dashboard:
1. Open **Authentication -> Providers** (or **Sign In / Providers -> Anonymous Sign-Ins**).
2. Enable **Allow anonymous sign-ins** (`signInAnonymously()`).
3. Save changes. MOSS relies on anonymous sessions so `auth.uid()` owns uploaded tapes cleanly without requiring user accounts.

## 3. Create Storage Bucket & Hardened RLS Policies
Open **SQL Editor** in your Supabase Dashboard and execute the full contents of [`supabase/room-tapes.sql`](../supabase/room-tapes.sql).

This creates:
- Public bucket `room-tapes` (45 MB limit, `audio/*` MIME filter)
- `INSERT` policy restricting authenticated/anonymous users to `<ROOMCODE>/<uuid>.<ext>` paths
- `SELECT` and `DELETE` policies restricted strictly to `owner = auth.uid()` (prevents listing or deleting other peers' files while still allowing public `<audio>` HTTP playback)

## 4. Realtime Settings
No Postgres tables are required—rooms use Supabase Realtime Broadcast (`self: false`) and Presence only. Ensure **Realtime** is enabled in Project Settings -> API (enabled by default on new Supabase projects).

## 5. Scheduled 24-Hour Storage Cleanup Edge Function
[`supabase/functions/cleanup-room-tapes/index.ts`](../supabase/functions/cleanup-room-tapes/index.ts) removes orphaned files in `room-tapes` older than 24 hours using server-side credentials.

To deploy & schedule it:
```bash
supabase functions deploy cleanup-room-tapes --no-verify-jwt
```
Then schedule an hourly or daily cron trigger (e.g. via Supabase Dashboard **Integrations -> Cron / pg_cron** calling `net.http_post` to `https://<project-ref>.supabase.co/functions/v1/cleanup-room-tapes` with `Authorization: Bearer <SERVICE_ROLE_KEY>` or scheduled Edge Function invocation).


## Phase 8 — Saved Sessions, Invite Previews & Sync Status

### 1. Run `supabase/room-sessions.sql`
Open Supabase Dashboard -> **SQL Editor** and execute the full contents of [`supabase/room-sessions.sql`](../supabase/room-sessions.sql).

This creates:
- Table `public.room_sessions` (RLS enabled with zero policies and table grants revoked so clients have no direct read/write access).
- `SECURITY DEFINER` RPCs (`get_room_session`, `save_room_session`, `delete_room_session`) restricted `TO authenticated` (which includes anonymous sessions).

### 2. Replace the Cleanup Edge Function (`cleanup-room-tapes`)
The old Phase 7 24-hour-only `cleanup-room-tapes` Edge Function **must be replaced** with the updated [`supabase/functions/cleanup-room-tapes/index.ts`](../supabase/functions/cleanup-room-tapes/index.ts).

The updated sweep:
1. Deletes expired `room_sessions` rows (`expires_at < now()`).
2. Preserves any object in `room-tapes` referenced by `storagePath` inside a non-expired saved session queue (kept up to 7 days with activity extension).
3. Deletes remaining unreferenced objects older than 24 hours.

Redeploy via CLI or Supabase MCP:
```bash
supabase functions deploy cleanup-room-tapes
```

### 3. Invite Link Previews (`NEXT_PUBLIC_SITE_URL`)
Add `NEXT_PUBLIC_SITE_URL` (e.g. `https://moss-sage.vercel.app`) to `.env.local` and Vercel Project Environment Variables so Open Graph and Twitter card `og:image` / `twitter:image` URLs resolve cleanly to your canonical origin.
