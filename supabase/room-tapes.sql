-- MOSS Phase 7: room-tapes bucket + hardened RLS policies
-- Run this in Supabase Dashboard -> SQL Editor.

INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'room-tapes',
  'room-tapes',
  true,
  47185920,
  ARRAY['audio/*']
)
ON CONFLICT (id) DO UPDATE SET
  public = EXCLUDED.public,
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS "room_tapes_insert_authenticated" ON storage.objects;
DROP POLICY IF EXISTS "room_tapes_select_own" ON storage.objects;
DROP POLICY IF EXISTS "room_tapes_delete_own" ON storage.objects;

-- Allow authenticated (including anonymous) users to upload ONLY to <ROOMCODE>/<uuid>.<ext>
CREATE POLICY "room_tapes_insert_authenticated"
ON storage.objects
FOR INSERT
TO authenticated
WITH CHECK (
  bucket_id = 'room-tapes'
  AND auth.uid() IS NOT NULL
  AND name ~* '^QZ-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp3|flac|ogg|opus|wav|m4a)$'
);

-- Owners may list/inspect only their own objects (public HTTP playback does not use storage.objects SELECT RLS)
CREATE POLICY "room_tapes_select_own"
ON storage.objects
FOR SELECT
TO authenticated
USING (
  bucket_id = 'room-tapes'
  AND owner = auth.uid()
);

-- Owners may delete only their own uploaded objects
CREATE POLICY "room_tapes_delete_own"
ON storage.objects
FOR DELETE
TO authenticated
USING (
  bucket_id = 'room-tapes'
  AND owner = auth.uid()
);
