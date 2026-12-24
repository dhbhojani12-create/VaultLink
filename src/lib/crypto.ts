import type { VaultIndexPayload, VaultMeta } from '../types';

const VERIFIER_PLAINTEXT = 'VAULTLINK-VERIFIER-V1';
const PBKDF2_ITERATIONS = 600_000;
const FILE_MAGIC = new Uint8Array([0x56, 0x4c, 0x45, 0x31]); // "VLE1"
const MAX_FILE_SIZE_BYTES = 150 * 1024 * 1024; // 150 MB safe browser memory cap

const KEY_DB_NAME = 'vaultlink-keystore';
const KEY_STORE_NAME = 'keys';

export { MAX_FILE_SIZE_BYTES };

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array<ArrayBuffer> {
  const binary = atob(b64);
  const buffer = new ArrayBuffer(binary.length);
  const bytes = new Uint8Array(buffer);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export async function sha256Hex(buffer: ArrayBuffer | Uint8Array): Promise<string> {
  const input = buffer instanceof Uint8Array ? buffer.slice().buffer : buffer;
  const digest = await crypto.subtle.digest('SHA-256', input);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export async function computeFingerprint(source: string): Promise<string> {
  const encoded = new TextEncoder().encode(`vaultlink-fp:${source}`);
  const hex = await sha256Hex(encoded);
  // 8 groups of 4 uppercase hex characters for readable visual verification
  const groups: string[] = [];
  for (let i = 0; i < 32; i += 4) {
    groups.push(hex.slice(i, i + 4).toUpperCase());
  }
  return groups.join(' ');
}

export function generateRecoveryPassphrase(): string {
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const random = crypto.getRandomValues(new Uint8Array(24));
  const chars = Array.from(random, (b) => alphabet[b % alphabet.length]);
  return [
    chars.slice(0, 6).join(''),
    chars.slice(6, 12).join(''),
    chars.slice(12, 18).join(''),
    chars.slice(18, 24).join(''),
  ].join('-');
}

export function scorePassphrase(passphrase: string): { score: number; label: string } {
  let score = 0;
  if (passphrase.length >= 10) score++;
  if (passphrase.length >= 16) score++;
  if (/[a-z]/.test(passphrase) && /[A-Z]/.test(passphrase)) score++;
  if (/\d/.test(passphrase)) score++;
  if (/[^a-zA-Z0-9]/.test(passphrase)) score++;

  if (passphrase.length < 8) return { score: 0, label: 'Too short (min 8 chars)' };
  if (score <= 2) return { score: 1, label: 'Fair' };
  if (score === 3) return { score: 2, label: 'Good' };
  if (score === 4) return { score: 3, label: 'Strong' };
  return { score: 4, label: 'Very strong' };
}

export async function deriveMasterKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations = PBKDF2_ITERATIONS
): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const baseKey = await crypto.subtle.importKey(
    'raw',
    enc.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );

  // Stored as non-extractable AES-256-GCM key so raw key bytes cannot be read back out
  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt,
      iterations,
      hash: 'SHA-256',
    },
    baseKey,
    {
      name: 'AES-GCM',
      length: 256,
    },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function createVaultMeta(passphrase: string): Promise<{ meta: VaultMeta; key: CryptoKey }> {
  const saltBytes = new Uint8Array(new ArrayBuffer(16));
  crypto.getRandomValues(saltBytes);
  const ivBytes = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(ivBytes);

  const key = await deriveMasterKey(passphrase, saltBytes, PBKDF2_ITERATIONS);
  const verifierBuf = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: ivBytes },
    key,
    new TextEncoder().encode(VERIFIER_PLAINTEXT)
  );
  const verifierCiphertext = bytesToBase64(new Uint8Array(verifierBuf));
  const vaultId = crypto.randomUUID();
  const fingerprint = await computeFingerprint(`${vaultId}:${verifierCiphertext}`);

  return {
    key,
    meta: {
      version: 1,
      vaultId,
      salt: bytesToBase64(saltBytes),
      iterations: PBKDF2_ITERATIONS,
      verifierIv: bytesToBase64(ivBytes),
      verifierCiphertext,
      fingerprint,
      createdAt: new Date().toISOString(),
    },
  };
}

export async function unlockVaultWithPassphrase(
  passphrase: string,
  meta: VaultMeta
): Promise<CryptoKey | null> {
  const saltBytes = base64ToBytes(meta.salt);
  const ivBytes = base64ToBytes(meta.verifierIv);
  const cipherBytes = base64ToBytes(meta.verifierCiphertext);

  const key = await deriveMasterKey(passphrase, saltBytes, meta.iterations || PBKDF2_ITERATIONS);
  try {
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes },
      key,
      cipherBytes
    );
    const decoded = new TextDecoder().decode(plainBuf);
    if (decoded !== VERIFIER_PLAINTEXT) return null;
    return key;
  } catch {
    return null;
  }
}

export async function verifyStoredKey(key: CryptoKey, meta: VaultMeta): Promise<boolean> {
  try {
    const ivBytes = base64ToBytes(meta.verifierIv);
    const cipherBytes = base64ToBytes(meta.verifierCiphertext);
    const plainBuf = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBytes },
      key,
      cipherBytes
    );
    return new TextDecoder().decode(plainBuf) === VERIFIER_PLAINTEXT;
  } catch {
    return false;
  }
}

// ---------- IndexedDB non-extractable key storage ----------

function openKeyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(KEY_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(KEY_STORE_NAME)) {
        db.createObjectStore(KEY_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function persistVaultKey(vaultId: string, key: CryptoKey): Promise<void> {
  const db = await openKeyDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(KEY_STORE_NAME, 'readwrite');
    tx.objectStore(KEY_STORE_NAME).put(key, `vault:${vaultId}`);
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

export async function loadPersistedVaultKey(vaultId: string): Promise<CryptoKey | null> {
  try {
    const db = await openKeyDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(KEY_STORE_NAME, 'readonly');
      const req = tx.objectStore(KEY_STORE_NAME).get(`vault:${vaultId}`);
      req.onsuccess = () => {
        db.close();
        resolve((req.result as CryptoKey | undefined) ?? null);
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

export async function clearPersistedVaultKey(vaultId?: string): Promise<void> {
  try {
    const db = await openKeyDb();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(KEY_STORE_NAME, 'readwrite');
      if (vaultId) {
        tx.objectStore(KEY_STORE_NAME).delete(`vault:${vaultId}`);
      } else {
        tx.objectStore(KEY_STORE_NAME).clear();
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

// ---------- Encrypted index manifest ----------

export async function encryptIndex(key: CryptoKey, index: VaultIndexPayload): Promise<Blob> {
  const iv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(iv);
  const plainBytes = new TextEncoder().encode(JSON.stringify(index));
  const cipherBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plainBytes);
  const cipherBytes = new Uint8Array(cipherBuf);
  const combined = new Uint8Array(FILE_MAGIC.length + iv.length + cipherBytes.length);
  combined.set(FILE_MAGIC, 0);
  combined.set(iv, FILE_MAGIC.length);
  combined.set(cipherBytes, FILE_MAGIC.length + iv.length);
  return new Blob([combined], { type: 'application/octet-stream' });
}

export async function decryptIndex(key: CryptoKey, rawBuffer: ArrayBuffer): Promise<VaultIndexPayload> {
  const bytes = new Uint8Array(rawBuffer);
  if (bytes.length < 16) {
    throw new Error('Encrypted vault index is corrupted or incomplete.');
  }
  for (let i = 0; i < FILE_MAGIC.length; i++) {
    if (bytes[i] !== FILE_MAGIC[i]) {
      throw new Error('Unrecognized vault index format.');
    }
  }
  const iv = bytes.slice(FILE_MAGIC.length, FILE_MAGIC.length + 12);
  const cipher = bytes.slice(FILE_MAGIC.length + 12);
  const plainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  const parsed = JSON.parse(new TextDecoder().decode(plainBuf)) as VaultIndexPayload;
  return parsed;
}

// ---------- Encrypted binary file envelope ----------
// Layout: [4B magic "VLE1"][12B metaIV][4B metaLen BE][metaCipher][12B dataIV][dataCipher]

export interface EncryptedFileMetaHeader {
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  kind: 'file' | 'note';
}

export async function encryptFilePayload(
  key: CryptoKey,
  dataBuffer: ArrayBuffer,
  header: Omit<EncryptedFileMetaHeader, 'sha256'>
): Promise<{ blob: Blob; sha256: string }> {
  if (dataBuffer.byteLength > MAX_FILE_SIZE_BYTES) {
    throw new Error('File exceeds the 150 MB in-browser encryption limit.');
  }

  const sha256 = await sha256Hex(dataBuffer);
  const fullHeader: EncryptedFileMetaHeader = { ...header, sha256 };

  const metaIv = new Uint8Array(new ArrayBuffer(12));
  const dataIv = new Uint8Array(new ArrayBuffer(12));
  crypto.getRandomValues(metaIv);
  crypto.getRandomValues(dataIv);

  const metaCipher = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: 'AES-GCM', iv: metaIv },
      key,
      new TextEncoder().encode(JSON.stringify(fullHeader))
    )
  );
  const dataCipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: dataIv }, key, dataBuffer)
  );

  const totalSize =
    FILE_MAGIC.length +
    metaIv.length +
    4 +
    metaCipher.length +
    dataIv.length +
    dataCipher.length;

  const out = new Uint8Array(totalSize);
  let offset = 0;
  out.set(FILE_MAGIC, offset);
  offset += FILE_MAGIC.length;

  out.set(metaIv, offset);
  offset += metaIv.length;

  const view = new DataView(out.buffer);
  view.setUint32(offset, metaCipher.length, false);
  offset += 4;

  out.set(metaCipher, offset);
  offset += metaCipher.length;

  out.set(dataIv, offset);
  offset += dataIv.length;

  out.set(dataCipher, offset);

  return {
    blob: new Blob([out], { type: 'application/octet-stream' }),
    sha256,
  };
}

export async function decryptFilePayload(
  key: CryptoKey,
  encryptedBuffer: ArrayBuffer
): Promise<{ data: ArrayBuffer; header: EncryptedFileMetaHeader }> {
  const bytes = new Uint8Array(encryptedBuffer);
  if (bytes.length < 32) {
    throw new Error('Encrypted file is too small or corrupted.');
  }
  for (let i = 0; i < FILE_MAGIC.length; i++) {
    if (bytes[i] !== FILE_MAGIC[i]) {
      throw new Error('Unrecognized encrypted file header.');
    }
  }

  let offset = FILE_MAGIC.length;
  const metaIv = bytes.slice(offset, offset + 12);
  offset += 12;

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const metaLen = view.getUint32(offset, false);
  offset += 4;

  if (offset + metaLen + 12 > bytes.length) {
    throw new Error('Encrypted file metadata length is invalid.');
  }

  const metaCipher = bytes.slice(offset, offset + metaLen);
  offset += metaLen;

  const dataIv = bytes.slice(offset, offset + 12);
  offset += 12;

  const dataCipher = bytes.slice(offset);

  const metaPlainBuf = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: metaIv }, key, metaCipher);
  const header = JSON.parse(new TextDecoder().decode(metaPlainBuf)) as EncryptedFileMetaHeader;

  const data = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: dataIv }, key, dataCipher);
  const computedHash = await sha256Hex(data);
  if (computedHash !== header.sha256) {
    throw new Error('Integrity check failed: file digest does not match.');
  }

  return { data, header };
}
