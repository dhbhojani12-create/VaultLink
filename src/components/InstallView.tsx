import React from 'react';
import { CheckCircle2, Download, Monitor, Smartphone } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

export const InstallView: React.FC = () => {
  const { isInstallable, isInstalled, isAndroid, isWindows, install } = usePWAInstall();

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-[#E4E7EC] bg-white p-6 dark:border-[#30363D] dark:bg-[#161B22]">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Install VaultLink on Android &amp; Windows
            </h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600 dark:text-slate-400">
              Install once as a standalone app on your Android phone and Windows PC. Your encryption key stays saved locally per device so launching feels instant.
            </p>
          </div>
          {isInstalled ? (
            <span className="inline-flex items-center gap-1.5 text-sm font-medium text-green-700 whitespace-nowrap shrink-0 dark:text-green-400">
              <CheckCircle2 className="h-4 w-4" />
              Running as installed app
            </span>
          ) : isInstallable ? (
            <button
              type="button"
              onClick={() => void install()}
              className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Download className="h-4 w-4" />
              Install on this device
            </button>
          ) : null}
        </div>
      </div>

      <div className="grid gap-6 md:grid-cols-2">
        {/* Android card */}
        <section className="rounded-xl border border-[#E4E7EC] bg-white p-6 dark:border-[#30363D] dark:bg-[#161B22]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Smartphone className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Android (Chrome / Edge)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isAndroid ? 'Detected current device' : 'Phone or tablet setup'}
              </p>
            </div>
          </div>
          <ol className="mt-5 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            <li>
              <span className="font-mono text-xs font-medium text-slate-400 mr-2">01.</span>
              Open this VaultLink URL in Chrome on your Android phone.
            </li>
            <li>
              <span className="font-mono text-xs font-medium text-slate-400 mr-2">02.</span>
              Tap <strong>Install App</strong> above, or open Chrome menu (⋮) and choose <strong>Add to Home screen</strong> / <strong>Install app</strong>.
            </li>
            <li>
              <span className="font-mono text-xs font-medium text-slate-400 mr-2">03.</span>
              Sign in with the same Google account and enter your master passphrase once to pair continuously.
            </li>
            <li>
              <span className="font-mono text-xs font-medium text-slate-400 mr-2">04.</span>
              Share photos, files, or links from any Android app directly to <strong>VaultLink</strong> via the system Share menu.
            </li>
          </ol>
        </section>

        {/* Windows card */}
        <section className="rounded-xl border border-[#E4E7EC] bg-white p-6 dark:border-[#30363D] dark:bg-[#161B22]">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Monitor className="h-5 w-5" />
            </div>
            <div>
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Windows 10 / 11 (Edge / Chrome)
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                {isWindows ? 'Detected current device' : 'Desktop or laptop setup'}
              </p>
            </div>
          </div>
          <ol className="mt-5 space-y-3 text-sm leading-relaxed text-slate-600 dark:text-slate-400">
            <li>
              <span className="font-mono text-xs font-medium text-slate-400 mr-2">01.</span>
              Open this VaultLink URL in Microsoft Edge or Google Chrome on Windows.
            </li>
            <li>
              <span className="font-mono text-xs font-medium text-slate-400 mr-2">02.</span>
              Click <strong>Install App</strong> above or the install icon inside the browser address bar.
            </li>
            <li>
              <span className="font-mono text-xs font-medium text-slate-400 mr-2">03.</span>
              Pin VaultLink to your taskbar or Startup apps to keep it ready for instant encrypted drops.
            </li>
          </ol>
        </section>
      </div>

      <div className="rounded-xl border border-[#E4E7EC] bg-white p-5 text-xs leading-relaxed text-slate-600 dark:border-[#30363D] dark:bg-[#161B22] dark:text-slate-400">
        Continuous syncing runs automatically whenever VaultLink is open or minimized as an installed window, polling your Google Drive folder at your chosen sync interval. Because web apps run inside the browser sandbox, background sync while completely closed is not supported without a native OS daemon.
      </div>
    </div>
  );
};
