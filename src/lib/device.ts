import type { DevicePlatform, LocalDeviceIdentity } from '../types';

const DEVICE_STORAGE_KEY = 'vaultlink_device_identity_v1';

export function detectPlatform(): DevicePlatform {
  if (typeof navigator === 'undefined') return 'other';
  const ua = navigator.userAgent.toLowerCase();
  if (/android/.test(ua)) return 'android';
  if (/win(dows|32|64|ce)/.test(ua)) return 'windows';
  if (/iphone|ipad|ipod/.test(ua)) return 'ios';
  if (/mac os x|macintosh/.test(ua)) return 'macos';
  if (/linux/.test(ua)) return 'linux';
  return 'other';
}

export function getPlatformLabel(platform: DevicePlatform): string {
  switch (platform) {
    case 'android':
      return 'Android';
    case 'windows':
      return 'Windows';
    case 'ios':
      return 'iOS';
    case 'macos':
      return 'macOS';
    case 'linux':
      return 'Linux';
    default:
      return 'Device';
  }
}

export function getDefaultDeviceName(platform: DevicePlatform): string {
  switch (platform) {
    case 'android':
      return 'Android Phone';
    case 'windows':
      return 'Windows PC';
    case 'ios':
      return 'iPhone / iPad';
    case 'macos':
      return 'Mac';
    case 'linux':
      return 'Linux PC';
    default:
      return 'My Device';
  }
}

export function getOrCreateLocalDeviceIdentity(preferredName?: string): LocalDeviceIdentity {
  try {
    const raw = localStorage.getItem(DEVICE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as LocalDeviceIdentity;
      if (preferredName && preferredName.trim() && parsed.name !== preferredName.trim()) {
        const updated = { ...parsed, name: preferredName.trim() };
        localStorage.setItem(DEVICE_STORAGE_KEY, JSON.stringify(updated));
        return updated;
      }
      return parsed;
    }
  } catch {
    // ignore storage errors
  }

  const platform = detectPlatform();
  const identity: LocalDeviceIdentity = {
    deviceId: crypto.randomUUID(),
    name: preferredName?.trim() || getDefaultDeviceName(platform),
    platform,
    pairedAt: new Date().toISOString(),
  };

  try {
    localStorage.setItem(DEVICE_STORAGE_KEY, JSON.stringify(identity));
  } catch {
    // ignore storage errors
  }
  return identity;
}

export function updateLocalDeviceName(name: string): LocalDeviceIdentity {
  return getOrCreateLocalDeviceIdentity(name);
}

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const exp = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, exp);
  return `${val >= 10 || exp === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[exp]}`;
}

export function formatRelativeTime(isoString: string): string {
  const ts = new Date(isoString).getTime();
  if (!Number.isFinite(ts)) return 'Unknown';
  const diffSec = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (diffSec < 15) return 'Just now';
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.round(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return new Date(ts).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function isDeviceOnlineRecently(isoString: string): boolean {
  const ts = new Date(isoString).getTime();
  if (!Number.isFinite(ts)) return false;
  return Date.now() - ts < 120_000;
}

export function safeDownloadBlob(blob: Blob, filename: string): void {
  const safeName = filename.replace(/[\\/:*?"<>|]/g, '_').trim() || 'download';
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = safeName;
  anchor.rel = 'noopener noreferrer';
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5_000);
}
