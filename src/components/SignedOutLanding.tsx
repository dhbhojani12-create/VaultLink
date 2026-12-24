import React from 'react';
import { ArrowLeftRight, Lock, Monitor, RefreshCw, ShieldCheck, Smartphone } from 'lucide-react';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface SignedOutLandingProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  notice: string | null;
  hasExistingSession?: boolean;
  userEmail?: string | null;
  onSignOutDifferentAccount?: () => void;
  darkMode: boolean;
  onToggleDark: () => void;
  pendingShareCount?: number;
}

export const SignedOutLanding: React.FC<SignedOutLandingProps> = ({
  onSignIn,
  isSigningIn,
  notice,
  hasExistingSession = false,
  userEmail = null,
  onSignOutDifferentAccount,
  darkMode,
  onToggleDark,
  pendingShareCount = 0,
}) => {
  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 dark:bg-[#0D1117] dark:text-[#E6EDF3]">
      {/* Minimal 3-zone top bar */}
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-8 px-6 py-5">
        <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0 dark:text-white">
          VaultLink
        </span>

        <nav className="hidden items-center gap-6 text-sm font-medium text-slate-600 md:flex dark:text-slate-400">
          <a href="#how-it-works" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0 dark:hover:text-white">
            How it works
          </a>
          <a href="#security" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0 dark:hover:text-white">
            Encryption
          </a>
          <a href="#platforms" className="transition-colors hover:text-slate-900 whitespace-nowrap shrink-0 dark:hover:text-white">
            Android &amp; Windows
          </a>
        </nav>

        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={onToggleDark}
            aria-label="Toggle color theme"
            className="rounded-lg border border-[#E4E7EC] bg-white px-3 py-2 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-[#30363D] dark:bg-[#161B22] dark:text-slate-300 dark:hover:bg-[#1f2630]"
          >
            {darkMode ? 'Light' : 'Dark'}
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-6 pb-20 pt-8 md:pt-14">
        <div className="grid items-stretch gap-10 lg:grid-cols-12 lg:gap-12">
          {/* Left hero column */}
          <div className="flex flex-col justify-center lg:col-span-7">
            <p className="text-xs font-medium tracking-wide text-blue-600 dark:text-blue-400">
              Android &amp; Windows · Google Drive · End-to-End Encrypted
            </p>
            <h1 className="font-display mt-3 max-w-2xl text-[clamp(2.2rem,4.4vw,3.5rem)] font-bold leading-[1.08] tracking-tight text-slate-950 [text-wrap:balance] dark:text-white">
              One-time setup for private transfers between phone and PC.
            </h1>
            <p className="mt-5 max-w-xl text-base leading-relaxed text-slate-600 dark:text-slate-400">
              Connect your Google Drive once. Every file, photo, and clipboard note is encrypted on your device with AES-256-GCM before it ever leaves your browser, then synced automatically across your Android and Windows devices.
            </p>

            <div className="mt-8 flex flex-wrap items-center gap-3">
              <GoogleSignInButton
                onClick={onSignIn}
                disabled={isSigningIn}
                label={
                  isSigningIn
                    ? 'Connecting…'
                    : hasExistingSession
                      ? 'Reconnect Google Drive'
                      : 'Sign in with Google'
                }
              />
              <PWAInstallButton variant="secondary" />
            </div>

            {pendingShareCount > 0 && (
              <div className="mt-4 max-w-xl rounded-lg border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-900 dark:border-blue-800/60 dark:bg-blue-950/50 dark:text-blue-200">
                {pendingShareCount} shared item{pendingShareCount === 1 ? '' : 's'} received from your phone. Sign in with Google to encrypt and send {pendingShareCount === 1 ? 'it' : 'them'} now.
              </div>
            )}

            {hasExistingSession && userEmail && (
              <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                <span>Signed in previously as {userEmail}. Reconnect to resume Google Drive access.</span>
                {onSignOutDifferentAccount && (
                  <button
                    type="button"
                    onClick={onSignOutDifferentAccount}
                    className="font-medium text-blue-600 underline underline-offset-2 hover:text-blue-700 dark:text-blue-400"
                  >
                    Switch account
                  </button>
                )}
              </div>
            )}

            {notice && (
              <div
                role="alert"
                className="mt-4 max-w-xl rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/50 dark:text-amber-200"
              >
                {notice}
              </div>
            )}

            <p className="mt-5 text-xs text-slate-500 dark:text-slate-500">
              Uses Google Drive access limited strictly to the dedicated VaultLink folder this app creates — your existing personal files stay untouched.
            </p>
          </div>

          {/* Right structural diagram panel */}
          <div className="flex flex-col justify-between rounded-2xl border border-[#E4E7EC] bg-white p-7 dark:border-[#30363D] dark:bg-[#161B22] lg:col-span-5">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                How your encrypted tunnel works
              </h2>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Zero-knowledge relay through your own Google Drive storage.
              </p>
            </div>

            <div className="my-8 flex flex-col gap-5">
              {/* Device bridge schematic */}
              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E4E7EC] bg-[#F6F7F9] px-5 py-5 dark:border-[#30363D] dark:bg-[#0D1117]">
                <div className="flex flex-col items-center gap-2 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-slate-800 shadow-sm dark:bg-[#161B22] dark:text-slate-100">
                    <Smartphone className="h-6 w-6" />
                  </div>
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Android</span>
                </div>

                <div className="flex flex-1 flex-col items-center gap-1.5">
                  <div className="flex w-full items-center gap-1.5">
                    <div className="h-px flex-1 bg-slate-300 dark:bg-slate-700" />
                    <div className="flex h-8 w-8 items-center justify-center rounded-full bg-blue-600 text-white">
                      <Lock className="h-3.5 w-3.5" />
                    </div>
                    <div className="h-px flex-1 bg-slate-300 dark:bg-slate-700" />
                  </div>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    AES-256-GCM
                  </span>
                </div>

                <div className="flex flex-col items-center gap-2 text-center">
                  <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-white text-slate-800 shadow-sm dark:bg-[#161B22] dark:text-slate-100">
                    <Monitor className="h-6 w-6" />
                  </div>
                  <span className="text-xs font-medium text-slate-700 dark:text-slate-300">Windows</span>
                </div>
              </div>

              <div className="space-y-3.5 pt-2 text-sm text-slate-600 dark:text-slate-400">
                <div className="flex items-start gap-3">
                  <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>Files and filenames are encrypted locally before uploading as opaque <code className="font-mono text-xs">.vlenc</code> blobs.</span>
                </div>
                <div className="flex items-start gap-3">
                  <RefreshCw className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>Your vault key stays saved on each paired device inside browser-protected storage for one-time setup.</span>
                </div>
                <div className="flex items-start gap-3">
                  <ArrowLeftRight className="mt-0.5 h-4 w-4 shrink-0 text-blue-600 dark:text-blue-400" />
                  <span>Transfer documents, photos, archives, and quick clipboard notes with SHA-256 integrity checks.</span>
                </div>
              </div>
            </div>

            <div className="border-t border-[#E4E7EC] pt-4 text-xs text-slate-500 dark:border-[#30363D] dark:text-slate-400">
              No external servers store your files or passphrase. Your Google Drive is the only cloud destination.
            </div>
          </div>
        </div>

        {/* Clean 3-column feature row below hero */}
        <section
          id="how-it-works"
          className="mt-16 grid gap-8 border-t border-[#E4E7EC] pt-12 md:grid-cols-3 dark:border-[#30363D]"
        >
          <div>
            <p className="font-mono text-xs font-medium text-slate-400 tabular-nums">01.</p>
            <h3 className="font-display mt-2 text-base font-semibold text-slate-900 dark:text-white">
              Sign in &amp; create your vault once
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Authorize Google Drive access for the dedicated VaultLink folder and set a master passphrase that derives your AES-256-GCM encryption key.
            </p>
          </div>
          <div id="security">
            <p className="font-mono text-xs font-medium text-slate-400 tabular-nums">02.</p>
            <h3 className="font-display mt-2 text-base font-semibold text-slate-900 dark:text-white">
              Pair your second device in seconds
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Open VaultLink on your Android phone or Windows PC, sign in with the same Google account, unlock once with your passphrase, and verify the shared safety number.
            </p>
          </div>
          <div id="platforms">
            <p className="font-mono text-xs font-medium text-slate-400 tabular-nums">03.</p>
            <h3 className="font-display mt-2 text-base font-semibold text-slate-900 dark:text-white">
              Install natively on Android &amp; Windows
            </h3>
            <p className="mt-2 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
              Add VaultLink to your Android home screen or Windows desktop/taskbar for a standalone window that keeps transfers continuously synced while open.
            </p>
          </div>
        </section>
      </main>
    </div>
  );
};
