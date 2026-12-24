import React, { useState } from 'react';
import { Check, Copy, Lock, Moon, ShieldCheck, Sun, Trash2 } from 'lucide-react';
import type { SyncIntervalSeconds, VaultMeta } from '../types';

interface SecurityViewProps {
  meta: VaultMeta;
  userEmail: string | null;
  syncInterval: SyncIntervalSeconds;
  onChangeSyncInterval: (val: SyncIntervalSeconds) => void;
  darkMode: boolean;
  onToggleDark: () => void;
  onLockVault: () => void;
  onRequestWipeVault: () => void;
}

export const SecurityView: React.FC<SecurityViewProps> = ({
  meta,
  userEmail,
  syncInterval,
  onChangeSyncInterval,
  darkMode,
  onToggleDark,
  onLockVault,
  onRequestWipeVault,
}) => {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(meta.fingerprint);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const intervals: Array<{ value: SyncIntervalSeconds; label: string }> = [
    { value: 10, label: 'Every 10s' },
    { value: 15, label: 'Every 15s' },
    { value: 30, label: 'Every 30s' },
    { value: 0, label: 'Manual' },
  ];

  return (
    <div className="space-y-6">
      <div className="grid gap-6 lg:grid-cols-2">
        {/* Encryption Spec Card */}
        <section className="rounded-xl border border-[#E4E7EC] bg-white p-6 dark:border-[#30363D] dark:bg-[#161B22]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                End-to-end encryption
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                All cryptography runs locally via the browser Web Crypto API.
              </p>
            </div>
          </div>

          <dl className="mt-5 divide-y divide-[#E4E7EC] text-sm dark:divide-[#30363D]">
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">File cipher</dt>
              <dd className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">AES-256-GCM</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">Key derivation</dt>
              <dd className="font-mono text-xs font-medium text-slate-900 tabular-nums dark:text-slate-100">
                PBKDF2-SHA256 ({meta.iterations.toLocaleString()} rounds)
              </dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">Integrity check</dt>
              <dd className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">SHA-256 per file</dd>
            </div>
            <div className="flex items-center justify-between gap-4 py-2.5">
              <dt className="text-slate-500 dark:text-slate-400">Google Drive folder</dt>
              <dd className="font-mono text-xs font-medium text-slate-900 dark:text-slate-100">VaultLink (encrypted blobs)</dd>
            </div>
            {userEmail && (
              <div className="flex items-center justify-between gap-4 py-2.5">
                <dt className="text-slate-500 dark:text-slate-400">Connected account</dt>
                <dd className="truncate font-mono text-xs font-medium text-slate-900 dark:text-slate-100">
                  {userEmail}
                </dd>
              </div>
            )}
          </dl>

          <div className="mt-5 rounded-lg border border-[#E4E7EC] bg-[#F6F7F9] p-3.5 dark:border-[#30363D] dark:bg-[#0D1117]">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Safety number fingerprint
              </span>
              <button
                type="button"
                onClick={() => void handleCopy()}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-green-600" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'Copied' : 'Copy'}
              </button>
            </div>
            <p className="mt-1.5 font-mono text-xs tracking-wider text-slate-900 dark:text-slate-100">
              {meta.fingerprint}
            </p>
          </div>
        </section>

        {/* Sync & Device Preferences */}
        <section className="rounded-xl border border-[#E4E7EC] bg-white p-6 dark:border-[#30363D] dark:bg-[#161B22]">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Sync &amp; preferences
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Control continuous polling cadence and local device security.
          </p>

          <div className="mt-6 space-y-6">
            <div>
              <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                Continuous sync interval
              </label>
              <div className="mt-2 grid grid-cols-2 gap-1.5 rounded-lg bg-[#EBEEF2] p-1 sm:grid-cols-4 dark:bg-[#0D1117]">
                {intervals.map((opt) => (
                  <button
                    key={opt.value}
                    type="button"
                    onClick={() => onChangeSyncInterval(opt.value)}
                    className={`min-h-[36px] rounded-md px-2 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                      syncInterval === opt.value
                        ? 'bg-white text-slate-900 shadow-xs dark:bg-[#242C38] dark:text-white'
                        : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200'
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>
              <p className="mt-1.5 text-[11px] text-slate-500 dark:text-slate-400">
                Sync also runs immediately whenever you return to this app window.
              </p>
            </div>

            <div className="flex items-center justify-between border-t border-[#E4E7EC] pt-5 dark:border-[#30363D]">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">Appearance</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Switch between light and dark mode.
                </p>
              </div>
              <button
                type="button"
                onClick={onToggleDark}
                className="inline-flex min-h-[38px] items-center gap-2 rounded-lg border border-[#E4E7EC] bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {darkMode ? 'Light mode' : 'Dark mode'}
              </button>
            </div>

            <div className="flex flex-col gap-3 border-t border-[#E4E7EC] pt-5 sm:flex-row sm:items-center sm:justify-between dark:border-[#30363D]">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white">Lock this device</p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Removes the saved key from this browser. Your Drive files stay intact.
                </p>
              </div>
              <button
                type="button"
                onClick={onLockVault}
                className="inline-flex min-h-[38px] shrink-0 items-center justify-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Lock className="h-3.5 w-3.5" />
                Lock vault
              </button>
            </div>
          </div>
        </section>
      </div>

      {/* Danger zone */}
      <section className="rounded-xl border border-red-200 bg-white p-6 dark:border-red-900/50 dark:bg-[#161B22]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h3 className="font-display text-sm font-semibold text-red-700 dark:text-red-400">
              Reset &amp; delete vault from Google Drive
            </h3>
            <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
              Permanently deletes all encrypted files, notes, and vault metadata inside the VaultLink folder in your Google Drive.
            </p>
          </div>
          <button
            type="button"
            onClick={onRequestWipeVault}
            className="inline-flex min-h-[40px] shrink-0 items-center justify-center gap-1.5 rounded-lg bg-red-600 px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-red-700 whitespace-nowrap"
          >
            <Trash2 className="h-3.5 w-3.5" />
            Delete vault
          </button>
        </div>
      </section>
    </div>
  );
};
