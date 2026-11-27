-- MOSS Phase 8: saved room sessions + RLS-locked RPC access
-- Execute this in Supabase Dashboard -> SQL Editor (or via Supabase CLI).

CREATE TABLE IF NOT EXISTS public.room_sessions (
  room_code text PRIMARY KEY CHECK (room_code ~ '^QZ-[A-HJ-KM-NP-Z2-9]{6}$'),
  name text NOT NULL DEFAULT 'SESSION',
  payload jsonb NOT NULL,
  rev integer NOT NULL DEFAULT 1 CHECK (rev >= 1),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL DEFAULT (now() + interval '7 days')
);

CREATE INDEX IF NOT EXISTS room_sessions_expires_idx
  ON public.room_sessions (expires_at);

-- Strict lockdown: zero direct table access for clients; access exclusively via SECURITY DEFINER RPCs
ALTER TABLE public.room_sessions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.room_sessions FROM public, anon, authenticated;

-- Friends-level trust note: caller identity is anonymous auth.uid() self-asserted within a shared room code.
CREATE OR REPLACE FUNCTION public.get_room_session(p_code text)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.room_sessions%ROWTYPE;
BEGIN
  IF (select auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  IF p_code IS NULL OR p_code !~ '^QZ-[A-HJ-KM-NP-Z2-9]{6}$' THEN
    RETURN NULL;
  END IF;

  UPDATE public.room_sessions
  SET expires_at = now() + interval '7 days'
  WHERE room_code = p_code
    AND expires_at > now()
  RETURNING * INTO v_row;

  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  RETURN jsonb_build_object(
    'roomCode', v_row.room_code,
    'name', v_row.name,
    'payload', v_row.payload,
    'rev', v_row.rev,
    'createdAt', v_row.created_at,
    'updatedAt', v_row.updated_at,
    'expiresAt', v_row.expires_at
  );
END;
$$;

CREATE OR REPLACE FUNCTION public.save_room_session(
  p_code text,
  p_name text,
  p_payload jsonb,
  p_expected_rev integer
)
RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing public.room_sessions%ROWTYPE;
  v_clean_name text;
  v_queue jsonb;
  v_item jsonb;
  v_total_bytes bigint := 0;
  v_item_bytes bigint := 0;
  v_storage_path text;
  v_new_rev integer;
BEGIN
  IF (select auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  IF p_code IS NULL OR p_code !~ '^QZ-[A-HJ-KM-NP-Z2-9]{6}$' THEN
    RAISE EXCEPTION 'INVALID_ROOM_CODE';
  END IF;

  v_clean_name := regexp_replace(coalesce(trim(p_name), ''), '[^A-Za-z0-9 _-]', '', 'g');
  v_clean_name := left(trim(v_clean_name), 24);
  IF length(v_clean_name) = 0 THEN
    v_clean_name := 'SESSION ' || p_code;
  END IF;

  IF p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD';
  END IF;

  IF octet_length(p_payload::text) > 65536 THEN
    RAISE EXCEPTION 'PAYLOAD_TOO_LARGE';
  END IF;

  IF jsonb_typeof(p_payload->'queue') <> 'array'
     OR jsonb_typeof(p_payload->'env') <> 'object'
     OR jsonb_typeof(p_payload->'playback') <> 'object' THEN
    RAISE EXCEPTION 'INVALID_PAYLOAD_SHAPE';
  END IF;

  v_queue := p_payload->'queue';
  IF jsonb_array_length(v_queue) > 12 THEN
    RAISE EXCEPTION 'QUEUE_TOO_LONG';
  END IF;

  FOR v_item IN SELECT value FROM jsonb_array_elements(v_queue)
  LOOP
    IF jsonb_typeof(v_item) <> 'object'
       OR jsonb_typeof(v_item->'trackId') <> 'string'
       OR length(v_item->>'trackId') = 0 THEN
      RAISE EXCEPTION 'INVALID_QUEUE_ITEM';
    END IF;

    IF v_item ? 'sizeBytes' AND jsonb_typeof(v_item->'sizeBytes') = 'number' THEN
      v_item_bytes := (v_item->>'sizeBytes')::bigint;
      IF v_item_bytes < 0 OR v_item_bytes > 47185920 THEN
        RAISE EXCEPTION 'INVALID_ITEM_SIZE';
      END IF;
      v_total_bytes := v_total_bytes + v_item_bytes;
    END IF;

    IF v_item ? 'storagePath' AND jsonb_typeof(v_item->'storagePath') = 'string' THEN
      v_storage_path := v_item->>'storagePath';
      IF v_storage_path <> '' AND (
        position('..' in v_storage_path) > 0
        OR left(v_storage_path, length(p_code) + 1) <> (p_code || '/')
      ) THEN
        RAISE EXCEPTION 'INVALID_STORAGE_PATH';
      END IF;
    END IF;
  END LOOP;

  IF v_total_bytes > 157286400 THEN
    RAISE EXCEPTION 'STORAGE_LIMIT_EXCEEDED';
  END IF;

  SELECT * INTO v_existing
  FROM public.room_sessions
  WHERE room_code = p_code
  FOR UPDATE;

  IF FOUND AND v_existing.expires_at > now() THEN
    IF now() - v_existing.updated_at < interval '3 seconds' THEN
      RAISE EXCEPTION 'TOO_FAST';
    END IF;

    IF p_expected_rev IS NULL OR v_existing.rev <> p_expected_rev THEN
      RAISE EXCEPTION 'REV_CONFLICT';
    END IF;

    v_new_rev := v_existing.rev + 1;
    UPDATE public.room_sessions
    SET name = v_clean_name,
        payload = p_payload,
        rev = v_new_rev,
        updated_at = now(),
        expires_at = now() + interval '7 days'
    WHERE room_code = p_code;

    RETURN v_new_rev;
  ELSIF FOUND THEN
    -- Expired record exists: overwrite cleanly at rev 1
    UPDATE public.room_sessions
    SET name = v_clean_name,
        payload = p_payload,
        rev = 1,
        created_at = now(),
        updated_at = now(),
        expires_at = now() + interval '7 days'
    WHERE room_code = p_code;

    RETURN 1;
  ELSE
    INSERT INTO public.room_sessions (room_code, name, payload, rev, created_at, updated_at, expires_at)
    VALUES (p_code, v_clean_name, p_payload, 1, now(), now(), now() + interval '7 days');

    RETURN 1;
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION public.delete_room_session(p_code text)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF (select auth.uid()) IS NULL THEN
    RAISE EXCEPTION 'UNAUTHENTICATED';
  END IF;

  IF p_code IS NULL OR p_code !~ '^QZ-[A-HJ-KM-NP-Z2-9]{6}$' THEN
    RAISE EXCEPTION 'INVALID_ROOM_CODE';
  END IF;

  DELETE FROM public.room_sessions WHERE room_code = p_code;
END;
$$;

REVOKE ALL ON FUNCTION public.get_room_session(text) FROM public, anon;
REVOKE ALL ON FUNCTION public.save_room_session(text, text, jsonb, integer) FROM public, anon;
REVOKE ALL ON FUNCTION public.delete_room_session(text) FROM public, anon;

GRANT EXECUTE ON FUNCTION public.get_room_session(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.save_room_session(text, text, jsonb, integer) TO authenticated;
GRANT EXECUTE ON FUNCTION public.delete_room_session(text) TO authenticated;
