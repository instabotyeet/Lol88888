import { CachedAssetEntry, SavedModelState } from '../types';

const DB_NAME = 'mmd_studio_offline_db';
const DB_VERSION = 2;
const STORE_NAME = 'assets';
const MODEL_SAVES_STORE = 'model_saves';

export interface StoredAssetPayload {
  id: string;
  name: string;
  kind: 'model' | 'motion' | 'audio';
  mimeType: string;
  buffer: ArrayBuffer;
  textures?: { path: string; mimeType: string; buffer: ArrayBuffer }[];
  createdAt: number;
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
      if (!db.objectStoreNames.contains(MODEL_SAVES_STORE)) {
        db.createObjectStore(MODEL_SAVES_STORE, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveCachedAsset(payload: StoredAssetPayload): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).put(payload);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage quota issues cleanly
  }
}

export async function getCachedAsset(id: string): Promise<StoredAssetPayload | null> {
  try {
    const db = await openDb();
    const res = await new Promise<StoredAssetPayload | undefined>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).get(id);
      req.onsuccess = () => resolve(req.result as StoredAssetPayload | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res || null;
  } catch {
    return null;
  }
}

export async function listCachedAssets(): Promise<CachedAssetEntry[]> {
  try {
    const db = await openDb();
    const items = await new Promise<StoredAssetPayload[]>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const req = tx.objectStore(STORE_NAME).getAll();
      req.onsuccess = () => resolve((req.result as StoredAssetPayload[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items
      .map((item) => ({
        id: item.id,
        name: item.name,
        kind: item.kind,
        sizeBytes:
          item.buffer.byteLength +
          (item.textures?.reduce((acc, t) => acc + t.buffer.byteLength, 0) || 0),
        createdAt: item.createdAt,
      }))
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch {
    return [];
  }
}

export async function deleteCachedAsset(id: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(id);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}

export async function saveModelChanges(state: SavedModelState): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MODEL_SAVES_STORE, 'readwrite');
      tx.objectStore(MODEL_SAVES_STORE).put(state);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore storage errors
  }
}

export async function getSavedModelChanges(key: string): Promise<SavedModelState | null> {
  try {
    const db = await openDb();
    const res = await new Promise<SavedModelState | undefined>((resolve, reject) => {
      const tx = db.transaction(MODEL_SAVES_STORE, 'readonly');
      const req = tx.objectStore(MODEL_SAVES_STORE).get(key);
      req.onsuccess = () => resolve(req.result as SavedModelState | undefined);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return res || null;
  } catch {
    return null;
  }
}

export async function listSavedModelChanges(): Promise<SavedModelState[]> {
  try {
    const db = await openDb();
    const items = await new Promise<SavedModelState[]>((resolve, reject) => {
      const tx = db.transaction(MODEL_SAVES_STORE, 'readonly');
      const req = tx.objectStore(MODEL_SAVES_STORE).getAll();
      req.onsuccess = () => resolve((req.result as SavedModelState[]) || []);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return items.sort((a, b) => b.savedAt - a.savedAt);
  } catch {
    return [];
  }
}

export async function deleteSavedModelChanges(key: string): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(MODEL_SAVES_STORE, 'readwrite');
      tx.objectStore(MODEL_SAVES_STORE).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
    db.close();
  } catch {
    // Ignore
  }
}
