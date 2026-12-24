export type DevicePlatform = 'android' | 'windows' | 'ios' | 'macos' | 'linux' | 'other';

export interface LocalDeviceIdentity {
  deviceId: string;
  name: string;
  platform: DevicePlatform;
  pairedAt: string;
}

export interface PairedDevice {
  deviceId: string;
  name: string;
  platform: DevicePlatform;
  pairedAt: string;
  lastSeen: string;
}

export interface VaultMeta {
  version: 1;
  vaultId: string;
  salt: string; // base64 16 bytes
  iterations: number;
  verifierIv: string; // base64 12 bytes
  verifierCiphertext: string; // base64 AES-GCM encrypted "VAULTLINK-VERIFIER-V1"
  fingerprint: string; // formatted hex safety number derived from SHA-256
  createdAt: string;
}

export interface VaultTransferItem {
  id: string;
  driveFileId: string;
  kind: 'file' | 'note';
  name: string;
  mimeType: string;
  size: number;
  sha256: string;
  senderDeviceId: string;
  senderDeviceName: string;
  senderPlatform: DevicePlatform;
  uploadedAt: string;
  notePreview?: string; // stored only inside encrypted index
}

export interface VaultIndexPayload {
  version: 1;
  updatedAt: string;
  items: VaultTransferItem[];
  devices: PairedDevice[];
}

export interface ActiveTransferTask {
  id: string;
  direction: 'upload' | 'download';
  name: string;
  size: number;
  progress: number; // 0..100
  stage: 'encrypting' | 'uploading' | 'downloading' | 'decrypting' | 'verifying' | 'done' | 'error' | 'cancelled';
  speedBytesPerSec?: number;
  error?: string;
}

export interface DriveStorageQuota {
  limit?: number;
  usage: number;
  usageInDrive?: number;
}

export type AppSection = 'transfers' | 'devices' | 'security' | 'install';

export type TransferFilter = 'all' | 'files' | 'notes' | 'android' | 'windows';

export type SyncIntervalSeconds = 10 | 15 | 30 | 0; // 0 = manual only
