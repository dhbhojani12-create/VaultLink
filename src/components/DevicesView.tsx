import React, { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Check, Copy, Pencil, ShieldCheck, Trash2 } from 'lucide-react';
import type { PairedDevice, VaultMeta } from '../types';
import { formatRelativeTime, getPlatformLabel, isDeviceOnlineRecently } from '../lib/device';
import { PlatformIcon } from './PlatformIcon';

interface DevicesViewProps {
  devices: PairedDevice[];
  currentDeviceId: string;
  meta: VaultMeta;
  onRenameCurrentDevice: (newName: string) => Promise<void>;
  onRequestRemoveDevice: (device: PairedDevice) => void;
}

export const DevicesView: React.FC<DevicesViewProps> = ({
  devices,
  currentDeviceId,
  meta,
  onRenameCurrentDevice,
  onRequestRemoveDevice,
}) => {
  const [editing, setEditing] = useState(false);
  const currentDevice = devices.find((d) => d.deviceId === currentDeviceId);
  const [nameInput, setNameInput] = useState(currentDevice?.name ?? '');
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [copiedFp, setCopiedFp] = useState(false);

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleSaveName = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!nameInput.trim()) return;
    await onRenameCurrentDevice(nameInput.trim());
    setEditing(false);
  };

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleCopyFingerprint = async () => {
    try {
      await navigator.clipboard.writeText(meta.fingerprint);
      setCopiedFp(true);
      setTimeout(() => setCopiedFp(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Connected Devices List */}
      <section className="rounded-xl border border-[#E4E7EC] bg-white dark:border-[#30363D] dark:bg-[#161B22] lg:col-span-7">
        <div className="border-b border-[#E4E7EC] px-6 py-4 dark:border-[#30363D]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Paired devices
          </h2>
          <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
            Devices sharing your encrypted Google Drive vault and AES-256-GCM key.
          </p>
        </div>

        <div className="divide-y divide-[#E4E7EC] dark:divide-[#30363D]">
          {devices.length === 0 ? (
            <div className="px-6 py-10 text-center text-sm text-slate-500 dark:text-slate-400">
              No devices registered yet.
            </div>
          ) : (
            devices.map((device) => {
              const isCurrent = device.deviceId === currentDeviceId;
              const activeNow = isDeviceOnlineRecently(device.lastSeen);

              return (
                <div
                  key={device.deviceId}
                  className="flex flex-col gap-3 px-6 py-4 sm:flex-row sm:items-center sm:justify-between"
                >
                  <div className="flex items-start gap-3.5 sm:items-center">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-[#F1F3F6] text-slate-700 dark:bg-[#0D1117] dark:text-slate-300">
                      <PlatformIcon platform={device.platform} className="h-5 w-5" />
                    </div>
                    <div>
                      {isCurrent && editing ? (
                        <form onSubmit={(e) => void handleSaveName(e)} className="flex items-center gap-2">
                          <input
                            type="text"
                            value={nameInput}
                            onChange={(e) => setNameInput(e.target.value)}
                            maxLength={48}
                            autoFocus
                            className="rounded-md border border-[#E4E7EC] bg-white px-2.5 py-1 text-sm text-slate-900 outline-none focus:border-blue-600 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white"
                          />
                          <button
                            type="submit"
                            className="rounded-md bg-blue-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-blue-700"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditing(false)}
                            className="rounded-md px-2 py-1 text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            Cancel
                          </button>
                        </form>
                      ) : (
                        <p className="text-sm font-medium text-slate-900 dark:text-white">
                          {device.name}
                          {isCurrent && (
                            <span className="ml-2 text-xs font-normal text-blue-600 dark:text-blue-400">
                              This device
                            </span>
                          )}
                        </p>
                      )}
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        <span>{getPlatformLabel(device.platform)}</span>
                        <span aria-hidden="true">·</span>
                        <span>
                          {activeNow ? 'Active recently' : `Last seen ${formatRelativeTime(device.lastSeen)}`}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>Paired {formatRelativeTime(device.pairedAt)}</span>
                      </div>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center justify-end gap-1.5">
                    {isCurrent && !editing && (
                      <button
                        type="button"
                        onClick={() => {
                          setNameInput(device.name);
                          setEditing(true);
                        }}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                        Rename
                      </button>
                    )}
                    {!isCurrent && (
                      <button
                        type="button"
                        onClick={() => onRequestRemoveDevice(device)}
                        aria-label={`Remove ${device.name}`}
                        className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-600 hover:border-red-200 hover:bg-red-50 hover:text-red-600 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-300 dark:hover:border-red-900/60 dark:hover:bg-red-950/50 dark:hover:text-red-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </section>

      {/* Pair Second Device Card */}
      <section className="rounded-xl border border-[#E4E7EC] bg-white p-6 dark:border-[#30363D] dark:bg-[#161B22] lg:col-span-5">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Pair another device
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          Scan this QR code with your Android phone camera to open VaultLink. Sign in with the same Google account and unlock once with your master passphrase.
        </p>

        <div className="mt-5 flex justify-center rounded-xl border border-[#E4E7EC] bg-white p-5 dark:border-[#30363D]">
          <QRCodeSVG
            value={appUrl || 'https://vaultlink.local'}
            size={168}
            level="M"
            fgColor="#0F172A"
            bgColor="#FFFFFF"
          />
        </div>

        <button
          type="button"
          onClick={() => void handleCopyUrl()}
          className="mt-4 flex min-h-[40px] w-full items-center justify-center gap-2 rounded-lg border border-[#E4E7EC] bg-[#F6F7F9] px-4 py-2 text-xs font-medium text-slate-800 transition-colors hover:bg-slate-200/70 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:bg-[#1f2630]"
        >
          {copiedUrl ? (
            <>
              <Check className="h-3.5 w-3.5 text-green-600" />
              App link copied
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" />
              Copy app link
            </>
          )}
        </button>

        <div className="mt-6 border-t border-[#E4E7EC] pt-5 dark:border-[#30363D]">
          <div className="flex items-center justify-between gap-2">
            <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 dark:text-slate-300">
              <ShieldCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              Shared safety number
            </span>
            <button
              type="button"
              onClick={() => void handleCopyFingerprint()}
              className="text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
            >
              {copiedFp ? 'Copied' : 'Copy'}
            </button>
          </div>
          <p className="mt-2 break-all rounded-lg border border-[#E4E7EC] bg-[#F6F7F9] px-3 py-2.5 font-mono text-xs tracking-wider text-slate-800 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200">
            {meta.fingerprint}
          </p>
          <p className="mt-2 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            Confirm this exact code matches on both your Android and Windows devices to verify end-to-end encryption integrity.
          </p>
        </div>
      </section>
    </div>
  );
};
