import type { DriveStorageQuota, VaultMeta } from '../types';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export const VAULT_FOLDER_NAME = 'VaultLink';
export const VAULT_META_FILENAME = 'vaultlink-meta.json';
export const VAULT_INDEX_FILENAME = 'vault-index.vlenc';

export class DriveAuthError extends Error {
  constructor(message = 'Your Google Drive session expired. Please reconnect to continue syncing.') {
    super(message);
    this.name = 'DriveAuthError';
  }
}

async function driveFetch(url: string, token: string, init?: RequestInit): Promise<Response> {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      ...(init?.headers ?? {}),
    },
  });
  if (res.status === 401) {
    throw new DriveAuthError();
  }
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    throw new Error(`Google Drive request failed (${res.status}). ${errText.slice(0, 180)}`);
  }
  return res;
}

function escapeDriveQuery(val: string): string {
  return val.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

export async function findVaultFolder(token: string): Promise<string | null> {
  const q = `mimeType = 'application/vnd.google-apps.folder' and name = '${escapeDriveQuery(VAULT_FOLDER_NAME)}' and trashed = false`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name,createdTime)&pageSize=5&orderBy=createdTime`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as { files?: Array<{ id: string }> };
  return data.files?.[0]?.id ?? null;
}

export async function createVaultFolder(token: string): Promise<string> {
  const res = await driveFetch(`${DRIVE_API}/files?fields=id`, token, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: VAULT_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
      description: 'End-to-end encrypted VaultLink transfer folder',
    }),
  });
  const data = (await res.json()) as { id: string };
  return data.id;
}

export async function findFileInFolder(
  token: string,
  folderId: string,
  name: string
): Promise<{ id: string; modifiedTime?: string } | null> {
  const q = `'${escapeDriveQuery(folderId)}' in parents and name = '${escapeDriveQuery(name)}' and trashed = false`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name,modifiedTime)&pageSize=5&orderBy=modifiedTime desc`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as { files?: Array<{ id: string; modifiedTime?: string }> };
  return data.files?.[0] ?? null;
}

export async function listVaultFiles(token: string, folderId: string): Promise<Array<{ id: string; name: string }>> {
  const q = `'${escapeDriveQuery(folderId)}' in parents and trashed = false`;
  const url = `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name)&pageSize=1000`;
  const res = await driveFetch(url, token);
  const data = (await res.json()) as { files?: Array<{ id: string; name: string }> };
  return data.files ?? [];
}

export async function readVaultMeta(
  token: string,
  folderId: string
): Promise<{ fileId: string; meta: VaultMeta } | null> {
  const file = await findFileInFolder(token, folderId, VAULT_META_FILENAME);
  if (!file) return null;
  const res = await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(file.id)}?alt=media`, token);
  const meta = (await res.json()) as VaultMeta;
  return { fileId: file.id, meta };
}

export async function uploadBlobMultipart(
  token: string,
  options: {
    folderId?: string;
    name: string;
    mimeType: string;
    blob: Blob;
    existingFileId?: string | null;
    onProgress?: (percent: number, speedBytesPerSec: number) => void;
    signal?: AbortSignal;
  }
): Promise<string> {
  const { folderId, name, mimeType, blob, existingFileId, onProgress, signal } = options;

  const metadata: Record<string, unknown> = { name, mimeType };
  if (!existingFileId && folderId) {
    metadata.parents = [folderId];
  }

  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob);

  const method = existingFileId ? 'PATCH' : 'POST';
  const url = existingFileId
    ? `${DRIVE_UPLOAD_API}/files/${encodeURIComponent(existingFileId)}?uploadType=multipart&fields=id`
    : `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id`;

  return new Promise<string>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    const startedAt = performance.now();

    if (signal) {
      if (signal.aborted) {
        reject(new DOMException('Upload cancelled', 'AbortError'));
        return;
      }
      signal.addEventListener('abort', () => xhr.abort(), { once: true });
    }

    xhr.open(method, url, true);
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.upload.onprogress = (ev) => {
      if (!ev.lengthComputable || !onProgress) return;
      const pct = Math.min(100, Math.round((ev.loaded / ev.total) * 100));
      const elapsedSec = Math.max(0.1, (performance.now() - startedAt) / 1000);
      onProgress(pct, ev.loaded / elapsedSec);
    };

    xhr.onload = () => {
      if (xhr.status === 401) {
        reject(new DriveAuthError());
        return;
      }
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const parsed = JSON.parse(xhr.responseText) as { id: string };
          onProgress?.(100, 0);
          resolve(parsed.id);
        } catch {
          reject(new Error('Invalid response received from Google Drive.'));
        }
      } else {
        reject(new Error(`Google Drive upload failed (${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading to Google Drive.'));
    xhr.onabort = () => reject(new DOMException('Upload cancelled', 'AbortError'));
    xhr.send(form);
  });
}

export async function writeVaultMeta(
  token: string,
  folderId: string,
  meta: VaultMeta,
  existingFileId?: string | null
): Promise<string> {
  const blob = new Blob([JSON.stringify(meta, null, 2)], { type: 'application/json' });
  return uploadBlobMultipart(token, {
    folderId,
    name: VAULT_META_FILENAME,
    mimeType: 'application/json',
    blob,
    existingFileId,
  });
}

export async function downloadDriveFile(
  token: string,
  fileId: string,
  options?: {
    expectedSize?: number;
    onProgress?: (percent: number, speedBytesPerSec: number) => void;
    signal?: AbortSignal;
  }
): Promise<ArrayBuffer> {
  const res = await driveFetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}?alt=media`, token, {
    signal: options?.signal,
  });

  if (!res.body || !options?.onProgress) {
    return res.arrayBuffer();
  }

  const contentLength =
    Number(res.headers.get('content-length')) || options.expectedSize || 0;
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  const startedAt = performance.now();

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      const elapsedSec = Math.max(0.1, (performance.now() - startedAt) / 1000);
      const pct = contentLength > 0 ? Math.min(99, Math.round((loaded / contentLength) * 100)) : 50;
      options.onProgress(pct, loaded / elapsedSec);
    }
  }

  const combined = new Uint8Array(loaded);
  let offset = 0;
  for (const c of chunks) {
    combined.set(c, offset);
    offset += c.byteLength;
  }
  options.onProgress(100, 0);
  return combined.buffer;
}

export async function deleteDriveFile(token: string, fileId: string): Promise<void> {
  const res = await fetch(`${DRIVE_API}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new DriveAuthError();
  // 404 is treated as already removed
  if (!res.ok && res.status !== 404) {
    throw new Error(`Could not delete file from Google Drive (${res.status}).`);
  }
}

export async function getDriveStorageQuota(token: string): Promise<DriveStorageQuota | null> {
  try {
    const res = await driveFetch(`${DRIVE_API}/about?fields=storageQuota`, token);
    const data = (await res.json()) as {
      storageQuota?: { limit?: string; usage?: string; usageInDrive?: string };
    };
    if (!data.storageQuota) return null;
    return {
      limit: data.storageQuota.limit ? Number(data.storageQuota.limit) : undefined,
      usage: Number(data.storageQuota.usage ?? 0),
      usageInDrive: data.storageQuota.usageInDrive ? Number(data.storageQuota.usageInDrive) : undefined,
    };
  } catch (err) {
    if (err instanceof DriveAuthError) throw err;
    return null;
  }
}
