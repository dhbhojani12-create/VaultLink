import type { VaultMeta } from '../types';

const CACHE_DB_NAME = 'vaultlink-vault-cache';
const CACHE_STORE_NAME = 'state';

export interface CachedVaultState {
  uid: string;
  folderId: string;
  metaFileId: string | null;
  indexFileId: string | null;
  meta: VaultMeta;
  encryptedIndex?: ArrayBuffer;
  lastSyncedAt: string | null;
}

function openCacheDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(CACHE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(CACHE_STORE_NAME)) {
        db.createObjectStore(CACHE_STORE_NAME, { keyPath: 'uid' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveVaultCache(state: CachedVaultState): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      tx.objectStore(CACHE_STORE_NAME).put(state);
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore storage quota/private mode errors
  }
}

export async function loadVaultCache(uid: string): Promise<CachedVaultState | null> {
  try {
    const db = await openCacheDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readonly');
      const req = tx.objectStore(CACHE_STORE_NAME).get(uid);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as CachedVaultState | undefined) ?? null);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return null;
  }
}

export async function clearVaultCache(uid?: string): Promise<void> {
  try {
    const db = await openCacheDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(CACHE_STORE_NAME, 'readwrite');
      if (uid) {
        tx.objectStore(CACHE_STORE_NAME).delete(uid);
      } else {
        tx.objectStore(CACHE_STORE_NAME).clear();
      }
      tx.oncomplete = () => {
        db.close();
        resolve();
      };
      tx.onerror = () => {
        db.close();
        reject(tx.error);
      };
    });
  } catch {
    // ignore cleanup failure
  }
}
