import { parseAudioMetadata } from '@/lib/audioMetadata';

export interface SavedTrackRecord {
  id: string;
  title: string;
  artist: string;
  album?: string;
  duration: number;
  mimeType: string;
  fileSize: number;
  addedAt: number;
  blob: Blob;
  coverBlob?: Blob;
  isBuiltIn?: false;
}

const DB_NAME = 'moss_tape_db';
const DB_VERSION = 1;
const STORE_NAME = 'tracks';

function openTapeDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof window === 'undefined' || !('indexedDB' in window)) {
      reject(new Error('IndexedDB is unavailable in this environment.'));
      return;
    }

    const req = window.indexedDB.open(DB_NAME, DB_VERSION);

    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        const store = db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        store.createIndex('addedAt', 'addedAt', { unique: false });
      }
    };

    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error || new Error('Failed to open moss_tape_db.'));
  });
}

function readAudioDuration(file: Blob): Promise<number> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || typeof document === 'undefined') {
      resolve(0);
      return;
    }

    const url = URL.createObjectURL(file);
    const audio = document.createElement('audio');
    audio.preload = 'metadata';

    let settled = false;
    const cleanup = (dur: number) => {
      if (settled) return;
      settled = true;
      audio.removeEventListener('loadedmetadata', onLoaded);
      audio.removeEventListener('error', onError);
      clearTimeout(timeout);
      audio.src = '';
      URL.revokeObjectURL(url);
      resolve(Number.isFinite(dur) && dur > 0 ? dur : 0);
    };

    const onLoaded = () => cleanup(audio.duration);
    const onError = () => cleanup(0);
    const timeout = setTimeout(() => cleanup(0), 5000);

    audio.addEventListener('loadedmetadata', onLoaded);
    audio.addEventListener('error', onError);
    audio.src = url;
  });
}

export async function getAllSavedTracks(): Promise<SavedTrackRecord[]> {
  try {
    const db = await openTapeDb();
    return await new Promise<SavedTrackRecord[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();

      req.onsuccess = () => {
        const rows = (req.result as SavedTrackRecord[]) || [];
        rows.sort((a, b) => a.addedAt - b.addedAt);
        resolve(rows);
      };
      req.onerror = () => reject(req.error || new Error('Failed to read saved tracks.'));
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
    });
  } catch {
    return [];
  }
}

export async function saveAudioFile(file: File): Promise<SavedTrackRecord> {
  const [meta, duration] = await Promise.all([
    parseAudioMetadata(file),
    readAudioDuration(file),
  ]);
  const mimeType = file.type || 'audio/mpeg';

  const record: SavedTrackRecord = {
    id: `tape_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`,
    title: meta.title,
    artist: meta.artist,
    album: meta.album,
    duration,
    mimeType,
    fileSize: file.size,
    addedAt: Date.now(),
    blob: new Blob([file], { type: mimeType }),
    coverBlob: meta.coverBlob,
    isBuiltIn: false,
  };

  const db = await openTapeDb();
  return await new Promise<SavedTrackRecord>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);

    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error || new Error('Failed to save audio file.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}

export async function deleteSavedTrack(id: string): Promise<void> {
  const db = await openTapeDb();
  return await new Promise<void>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.delete(id);

    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error || new Error('Failed to delete saved track.'));
    tx.oncomplete = () => db.close();
    tx.onerror = () => db.close();
  });
}
