import React, { useState } from 'react';
import { Copy, Eye, EyeOff, KeyRound, Lock, ShieldCheck, Check, RefreshCw } from 'lucide-react';
import type { VaultMeta } from '../types';
import {
  createVaultMeta,
  generateRecoveryPassphrase,
  persistVaultKey,
  scorePassphrase,
  unlockVaultWithPassphrase,
} from '../lib/crypto';
import { getDefaultDeviceName, detectPlatform, updateLocalDeviceName } from '../lib/device';

interface VaultSetupProps {
  mode: 'create' | 'unlock';
  existingMeta: VaultMeta | null;
  userEmail: string | null;
  onVaultReady: (args: {
    key: CryptoKey;
    meta: VaultMeta;
    deviceName: string;
    isNewVault: boolean;
  }) => Promise<void>;
  onSignOut: () => void;
}

export const VaultSetup: React.FC<VaultSetupProps> = ({
  mode,
  existingMeta,
  userEmail,
  onVaultReady,
  onSignOut,
}) => {
  const defaultPlatform = detectPlatform();
  const [deviceName, setDeviceName] = useState(() => getDefaultDeviceName(defaultPlatform));
  const [passphrase, setPassphrase] = useState('');
  const [confirmPassphrase, setConfirmPassphrase] = useState('');
  const [rememberOnDevice, setRememberOnDevice] = useState(true);
  const [showPass, setShowPass] = useState(false);
  const [copiedPhrase, setCopiedPhrase] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const strength = scorePassphrase(passphrase);

  const handleGenerate = () => {
    const generated = generateRecoveryPassphrase();
    setPassphrase(generated);
    setConfirmPassphrase(generated);
    setShowPass(true);
    setError(null);
  };

  const handleCopyPhrase = async () => {
    if (!passphrase) return;
    try {
      await navigator.clipboard.writeText(passphrase);
      setCopiedPhrase(true);
      setTimeout(() => setCopiedPhrase(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const trimmedDevice = deviceName.trim() || getDefaultDeviceName(defaultPlatform);

    if (mode === 'create') {
      if (passphrase.length < 8) {
        setError('Choose a passphrase of at least 8 characters to protect your files.');
        return;
      }
      if (passphrase !== confirmPassphrase) {
        setError('Passphrases do not match.');
        return;
      }
      setSubmitting(true);
      try {
        const { meta, key } = await createVaultMeta(passphrase);
        updateLocalDeviceName(trimmedDevice);
        if (rememberOnDevice) {
          await persistVaultKey(meta.vaultId, key);
        }
        await onVaultReady({ key, meta, deviceName: trimmedDevice, isNewVault: true });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Failed to initialize your encrypted vault.');
      } finally {
        setSubmitting(false);
      }
    } else {
      if (!existingMeta) {
        setError('Vault metadata could not be found in Google Drive.');
        return;
      }
      if (!passphrase) {
        setError('Enter your vault passphrase to unlock this device.');
        return;
      }
      setSubmitting(true);
      try {
        const key = await unlockVaultWithPassphrase(passphrase, existingMeta);
        if (!key) {
          setError('Incorrect passphrase. Please double-check and try again.');
          return;
        }
        updateLocalDeviceName(trimmedDevice);
        if (rememberOnDevice) {
          await persistVaultKey(existingMeta.vaultId, key);
        }
        await onVaultReady({ key, meta: existingMeta, deviceName: trimmedDevice, isNewVault: false });
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Unable to unlock vault on this device.');
      } finally {
        setSubmitting(false);
      }
    }
  };

  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-[#F6F7F9] px-4 py-10 dark:bg-[#0D1117]">
      <div className="w-full max-w-lg rounded-2xl border border-[#E4E7EC] bg-white p-7 shadow-sm dark:border-[#30363D] dark:bg-[#161B22] sm:p-8">
        <div className="flex items-center justify-between gap-4">
          <div className="flex h-11 w-11 items-center justify-center rounded-xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
            {mode === 'create' ? <ShieldCheck className="h-6 w-6" /> : <KeyRound className="h-6 w-6" />}
          </div>
          <button
            type="button"
            onClick={onSignOut}
            className="text-xs font-medium text-slate-500 transition-colors hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
          >
            Sign out
          </button>
        </div>

        <h1 className="font-display mt-5 text-xl font-bold tracking-tight text-slate-900 dark:text-white">
          {mode === 'create' ? 'Create your encrypted vault' : 'Unlock your VaultLink vault'}
        </h1>
        <p className="mt-1.5 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
          {mode === 'create'
            ? 'One-time setup. Your passphrase derives an AES-256-GCM key locally in your browser and never leaves your devices.'
            : 'An existing encrypted vault was found in your Google Drive. Enter your master passphrase once to pair this device.'}
        </p>

        {userEmail && (
          <p className="mt-2 font-mono text-xs text-slate-500 dark:text-slate-400">
            Google Drive: {userEmail}
          </p>
        )}

        <form onSubmit={handleSubmit} className="mt-6 space-y-5">
          <div>
            <label
              htmlFor="device-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              Device name
            </label>
            <input
              id="device-name"
              type="text"
              value={deviceName}
              onChange={(e) => setDeviceName(e.target.value)}
              placeholder="e.g., Pixel 9 Pro or Work Laptop"
              maxLength={48}
              className="mt-1.5 w-full rounded-lg border border-[#E4E7EC] bg-white px-3.5 py-2.5 text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white dark:focus:border-blue-500"
            />
          </div>

          <div>
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="vault-passphrase"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Master passphrase
              </label>
              {mode === 'create' && (
                <button
                  type="button"
                  onClick={handleGenerate}
                  className="inline-flex items-center gap-1 text-xs font-medium text-blue-600 hover:text-blue-700 dark:text-blue-400"
                >
                  <RefreshCw className="h-3 w-3" />
                  Generate strong phrase
                </button>
              )}
            </div>

            <div className="relative mt-1.5">
              <input
                id="vault-passphrase"
                type={showPass ? 'text' : 'password'}
                value={passphrase}
                onChange={(e) => setPassphrase(e.target.value)}
                autoComplete={mode === 'create' ? 'new-password' : 'current-password'}
                placeholder={mode === 'create' ? 'Minimum 8 characters' : 'Enter vault passphrase'}
                className="w-full rounded-lg border border-[#E4E7EC] bg-white py-2.5 pl-3.5 pr-20 font-mono text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white dark:focus:border-blue-500"
              />
              <div className="absolute inset-y-0 right-1.5 flex items-center gap-1">
                {mode === 'create' && passphrase && (
                  <button
                    type="button"
                    onClick={handleCopyPhrase}
                    aria-label="Copy passphrase"
                    className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                  >
                    {copiedPhrase ? <Check className="h-4 w-4 text-green-600" /> : <Copy className="h-4 w-4" />}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowPass((v) => !v)}
                  aria-label={showPass ? 'Hide passphrase' : 'Show passphrase'}
                  className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
                >
                  {showPass ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>

            {mode === 'create' && passphrase && (
              <div className="mt-2 flex items-center justify-between gap-3">
                <div className="flex flex-1 gap-1">
                  {[0, 1, 2, 3].map((idx) => (
                    <div
                      key={idx}
                      className={`h-1 flex-1 rounded-full transition-colors ${
                        strength.score > idx
                          ? strength.score <= 1
                            ? 'bg-amber-500'
                            : strength.score === 2
                              ? 'bg-blue-500'
                              : 'bg-green-600'
                          : 'bg-slate-200 dark:bg-slate-800'
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                  {strength.label}
                </span>
              </div>
            )}
          </div>

          {mode === 'create' && (
            <div>
              <label
                htmlFor="confirm-passphrase"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300"
              >
                Confirm master passphrase
              </label>
              <input
                id="confirm-passphrase"
                type={showPass ? 'text' : 'password'}
                value={confirmPassphrase}
                onChange={(e) => setConfirmPassphrase(e.target.value)}
                autoComplete="new-password"
                placeholder="Re-enter your passphrase"
                className="mt-1.5 w-full rounded-lg border border-[#E4E7EC] bg-white px-3.5 py-2.5 font-mono text-sm text-slate-900 outline-none transition focus:border-blue-600 focus:ring-2 focus:ring-blue-600/20 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-white dark:focus:border-blue-500"
              />
            </div>
          )}

          <label className="flex cursor-pointer items-start gap-2.5 text-xs text-slate-600 dark:text-slate-400">
            <input
              type="checkbox"
              checked={rememberOnDevice}
              onChange={(e) => setRememberOnDevice(e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            <span>
              Remember encryption key on this device (non-extractable browser storage) so you only need to set up once.
            </span>
          </label>

          {mode === 'create' && (
            <p className="rounded-lg border border-[#E4E7EC] bg-[#F6F7F9] px-3.5 py-2.5 text-xs leading-relaxed text-slate-600 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-400">
              Save this passphrase somewhere safe. Because encryption is end-to-end, nobody — including Google — can recover your files if you lose it.
            </p>
          )}

          {mode === 'unlock' && existingMeta && (
            <div className="rounded-lg border border-[#E4E7EC] bg-[#F6F7F9] px-3.5 py-2.5 dark:border-[#30363D] dark:bg-[#0D1117]">
              <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                Vault safety fingerprint
              </p>
              <p className="mt-1 font-mono text-xs tracking-wider text-slate-800 dark:text-slate-200">
                {existingMeta.fingerprint}
              </p>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-700 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-300"
            >
              {error}
            </div>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2 disabled:opacity-60 dark:focus-visible:ring-offset-[#161B22]"
          >
            <Lock className="h-4 w-4" />
            {submitting
              ? mode === 'create'
                ? 'Deriving key & creating vault…'
                : 'Verifying key…'
              : mode === 'create'
                ? 'Create encrypted vault'
                : 'Unlock & pair device'}
          </button>
        </form>
      </div>
    </div>
  );
};
