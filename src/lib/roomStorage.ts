import { ensureAnonSession, getSupabase, isSupabaseConfigured } from '@/lib/supabase';

export const ROOM_TAPES_BUCKET = 'room-tapes';
export const MAX_TRACK_BYTES = 45 * 1024 * 1024; // 45 MB
export const MAX_SESSION_TRACKS = 12;
export const MAX_SESSION_BYTES = 150 * 1024 * 1024; // 150 MB
export const ROOM_COPYRIGHT_NOTICE =
  'Only share audio you have the right to share. Tapes in saved sessions are kept up to 7 days.';

const NOTICE_STORAGE_KEY = 'moss_room_upload_notice_ack';
const ROOM_CODE_PATTERN = /^QZ-[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{6}$/;

const ALLOWED_EXTENSIONS = new Set(['mp3', 'flac', 'ogg', 'opus', 'wav', 'm4a']);

const EXT_DEFAULT_MIME: Record<string, string> = {
  mp3: 'audio/mpeg',
  flac: 'audio/flac',
  ogg: 'audio/ogg',
  opus: 'audio/opus',
  wav: 'audio/wav',
  m4a: 'audio/mp4',
};

const uploadedPathsByRoom = new Map<string, Set<string>>();

export interface UploadRoomTrackResult {
  publicUrl: string;
  storagePath: string;
  trackId: string;
  shouldShowNotice: boolean;
}

export function hasSeenRoomUploadNotice(): boolean {
  if (typeof window === 'undefined') return true;
  try {
    return localStorage.getItem(NOTICE_STORAGE_KEY) === 'true';
  } catch {
    return false;
  }
}

export function consumeFirstRoomUploadNotice(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    if (localStorage.getItem(NOTICE_STORAGE_KEY) === 'true') {
      return false;
    }
    localStorage.setItem(NOTICE_STORAGE_KEY, 'true');
    return true;
  } catch {
    return false;
  }
}

function getValidatedExtAndMime(file: File): { ext: string; mimeType: string } {
  const parts = file.name.trim().split('.');
  const rawExt = parts.length > 1 ? parts[parts.length - 1].toLowerCase() : '';
  if (!ALLOWED_EXTENSIONS.has(rawExt)) {
    throw new Error('Unsupported format. Allowed: mp3, flac, ogg, opus, wav, m4a.');
  }

  const rawMime = (file.type || '').trim().toLowerCase();
  if (rawMime && !rawMime.startsWith('audio/') && rawMime !== 'application/ogg') {
    throw new Error(`Invalid MIME type "${rawMime}". Expected audio/*.`);
  }

  return {
    ext: rawExt,
    mimeType: rawMime || EXT_DEFAULT_MIME[rawExt] || 'audio/mpeg',
  };
}

function rememberUploadedPath(roomCode: string, storagePath: string) {
  let set = uploadedPathsByRoom.get(roomCode);
  if (!set) {
    set = new Set<string>();
    uploadedPathsByRoom.set(roomCode, set);
  }
  set.add(storagePath);
}

function forgetUploadedPath(storagePath: string) {
  uploadedPathsByRoom.forEach((set) => {
    set.delete(storagePath);
  });
}

export async function uploadRoomTrack(
  roomCode: string,
  file: File,
  onProgress?: (percent: number) => void
): Promise<UploadRoomTrackResult> {
  if (!isSupabaseConfigured) {
    throw new Error('ROOMS OFFLINE // SUPABASE NOT CONFIGURED');
  }
  if (!ROOM_CODE_PATTERN.test(roomCode)) {
    throw new Error('Invalid room code.');
  }
  if (file.size <= 0 || file.size > MAX_TRACK_BYTES) {
    throw new Error('Track exceeds 45 MB limit or is empty.');
  }

  const { ext, mimeType } = getValidatedExtAndMime(file);
  const shouldShowNotice = consumeFirstRoomUploadNotice();

  onProgress?.(5);
  const supabase = await getSupabase();
  if (!supabase) {
    throw new Error('Supabase client unavailable.');
  }
  await ensureAnonSession();
  onProgress?.(20);

  const trackId = crypto.randomUUID();
  const storagePath = `${roomCode}/${trackId}.${ext}`;

  // Synthetic midpoint progress tick while XHR/fetch upload resolves in supabase-js
  let simPct = 20;
  const progressTimer =
    typeof onProgress === 'function'
      ? setInterval(() => {
          simPct = Math.min(92, simPct + 12);
          onProgress(simPct);
        }, 250)
      : null;

  try {
    const { error } = await supabase.storage.from(ROOM_TAPES_BUCKET).upload(storagePath, file, {
      contentType: mimeType,
      upsert: false,
      cacheControl: '3600',
    });
    if (error) {
      throw new Error(error.message || 'Upload failed.');
    }
  } finally {
    if (progressTimer) clearInterval(progressTimer);
  }

  rememberUploadedPath(roomCode, storagePath);
  const { data } = supabase.storage.from(ROOM_TAPES_BUCKET).getPublicUrl(storagePath);
  onProgress?.(100);

  return {
    publicUrl: data.publicUrl,
    storagePath,
    trackId,
    shouldShowNotice,
  };
}

export async function deleteRoomTrack(storagePath: string): Promise<void> {
  if (!isSupabaseConfigured || !storagePath.trim()) return;
  forgetUploadedPath(storagePath);

  try {
    const supabase = await getSupabase();
    if (!supabase) return;
    await ensureAnonSession();
    await supabase.storage.from(ROOM_TAPES_BUCKET).remove([storagePath]);
  } catch {
    // Best effort cleanup; 24h cron sweeps any stragglers
  }
}

export async function deleteMyRoomTracks(roomCode: string): Promise<void> {
  if (!isSupabaseConfigured || !ROOM_CODE_PATTERN.test(roomCode)) return;

  const toDelete = new Set<string>(uploadedPathsByRoom.get(roomCode) ?? []);
  uploadedPathsByRoom.delete(roomCode);

  try {
    const supabase = await getSupabase();
    if (!supabase) return;
    const session = await ensureAnonSession();
    if (!session) return;

    // SELECT RLS restricts list() to objects owned by auth.uid()
    const { data } = await supabase.storage.from(ROOM_TAPES_BUCKET).list(roomCode, { limit: 100 });
    if (Array.isArray(data)) {
      for (const entry of data) {
        if (entry.name && !entry.name.endsWith('/')) {
          toDelete.add(`${roomCode}/${entry.name}`);
        }
      }
    }

    if (toDelete.size > 0) {
      await supabase.storage.from(ROOM_TAPES_BUCKET).remove(Array.from(toDelete));
    }
  } catch {
    // Best effort only; never wipe other members' tracks
  }
}
