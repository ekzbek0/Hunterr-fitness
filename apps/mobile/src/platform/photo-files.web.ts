/**
 * Web preview photo storage: images live in a separate IndexedDB database in
 * this browser profile only (never in the main document or a backup).
 */
import * as ImagePicker from 'expo-image-picker';

import type { PhotoFiles, PickedPhoto } from '@/services/photo-service';

export const CAMERA_SUPPORTED = false;
/** Larger images are refused instead of filling browser storage. */
export const MAX_WEB_PHOTO_BYTES = 4 * 1024 * 1024;

const DB = 'avci-photos';
const STORE = 'files';
let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

async function run<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const req = fn(tx.objectStore(STORE));
    tx.oncomplete = () => resolve(req.result);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export const photoFiles: PhotoFiles = {
  async save(id, source) {
    let dataUri: string;
    if (source.base64) dataUri = `data:${source.mimeType ?? 'image/jpeg'};base64,${source.base64}`;
    else if (source.uri.startsWith('data:image/')) dataUri = source.uri;
    else throw new Error('unsupported source');
    if (dataUri.length * 0.75 > MAX_WEB_PHOTO_BYTES) throw new Error('too large');
    await run('readwrite', (s) => s.put(dataUri, id));
  },
  async uri(id) {
    const v = await run('readonly', (s) => s.get(id) as IDBRequest<string | undefined>);
    return typeof v === 'string' ? v : null;
  },
  async remove(id) {
    await run('readwrite', (s) => s.delete(id));
  },
  async prune(keep) {
    const keys = (await run('readonly', (s) => s.getAllKeys())) as IDBValidKey[];
    for (const k of keys) if (typeof k === 'string' && !keep.has(k)) await run('readwrite', (s) => s.delete(k));
  },
  async clear() {
    await run('readwrite', (s) => s.clear());
  },
};

export type PickOutcome = { status: 'picked'; photo: PickedPhoto } | { status: 'cancelled' } | { status: 'denied' };

export async function pickPhoto(_source: 'library' | 'camera'): Promise<PickOutcome> {
  const r = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 0.7, base64: true, allowsMultipleSelection: false });
  if (r.canceled || r.assets.length === 0) return { status: 'cancelled' };
  const a = r.assets[0];
  return { status: 'picked', photo: { uri: a.uri, base64: a.base64 ?? null, mimeType: a.mimeType ?? null } };
}
