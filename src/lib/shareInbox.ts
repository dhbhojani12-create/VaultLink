export const SHARE_DB_NAME = 'vaultlink-share-inbox';
export const SHARE_STORE_NAME = 'pending';

export interface StoredSharedFile {
  name: string;
  type: string;
  size: number;
  blob: Blob;
}

export interface PendingSharePayload {
  id: string;
  title: string;
  text: string;
  url: string;
  files: StoredSharedFile[];
  createdAt: string;
}

function openShareDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(SHARE_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(SHARE_STORE_NAME)) {
        db.createObjectStore(SHARE_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveSharedPayload(payload: PendingSharePayload): Promise<void> {
  const db = await openShareDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(SHARE_STORE_NAME, 'readwrite');
    tx.objectStore(SHARE_STORE_NAME).put(payload);
    tx.oncomplete = () => {
      db.close();
      resolve();
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}

export async function peekSharedPayloads(): Promise<PendingSharePayload[]> {
  try {
    const db = await openShareDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(SHARE_STORE_NAME, 'readonly');
      const req = tx.objectStore(SHARE_STORE_NAME).getAll();
      req.onsuccess = () => {
        db.close();
        const items = (req.result as PendingSharePayload[] | undefined) ?? [];
        items.sort(
          (a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime()
        );
        resolve(items);
      };
      req.onerror = () => {
        db.close();
        reject(req.error);
      };
    });
  } catch {
    return [];
  }
}

export async function removeSharedPayload(id: string): Promise<void> {
  try {
    const db = await openShareDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(SHARE_STORE_NAME, 'readwrite');
      tx.objectStore(SHARE_STORE_NAME).delete(id);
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
