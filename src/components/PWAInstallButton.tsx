import React, { useState } from 'react';
import { Download, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'primary' | 'secondary' | 'compact';
  className?: string;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'primary',
  className = '',
}) => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  if (isInstalled) {
    if (variant === 'compact') return null;
    return (
      <span className={`inline-flex items-center gap-1.5 text-xs font-medium text-green-700 dark:text-green-400 ${className}`}>
        <CheckCircle2 className="h-4 w-4" />
        Installed
      </span>
    );
  }

  const baseStyles =
    variant === 'primary'
      ? 'inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0'
      : variant === 'secondary'
        ? 'inline-flex min-h-[46px] items-center justify-center gap-2 rounded-lg border border-[#E4E7EC] bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-[#30363D] dark:bg-[#161B22] dark:text-slate-200 dark:hover:bg-[#1f2630]'
        : 'inline-flex min-h-[38px] items-center justify-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:bg-slate-800';

  if (isInstallable) {
    return (
      <button type="button" onClick={() => void install()} className={`${baseStyles} ${className}`}>
        <Download className="h-4 w-4" />
        Install App
      </button>
    );
  }

  if (isIOS) {
    return (
      <>
        <button
          type="button"
          onClick={() => setShowIOSGuide(true)}
          className={`${baseStyles} ${className}`}
        >
          <Download className="h-4 w-4" />
          Install on iOS
        </button>

        {showIOSGuide && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/50 p-4"
            role="dialog"
            aria-modal="true"
            onClick={() => setShowIOSGuide(false)}
          >
            <div
              className="w-full max-w-sm rounded-xl border border-[#E4E7EC] bg-white p-6 shadow-xl dark:border-[#30363D] dark:bg-[#161B22]"
              onClick={(e) => e.stopPropagation()}
            >
              <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                Install on iPhone / iPad
              </h3>
              <ol className="mt-3 list-inside list-decimal space-y-2 text-sm text-slate-600 dark:text-slate-300">
                <li>Tap the <strong>Share</strong> button in Safari.</li>
                <li>Scroll down and tap <strong>Add to Home Screen</strong>.</li>
                <li>Tap <strong>Add</strong> to launch VaultLink full-screen.</li>
              </ol>
              <button
                type="button"
                onClick={() => setShowIOSGuide(false)}
                className="mt-5 w-full rounded-lg bg-slate-900 py-2.5 text-sm font-medium text-white hover:bg-slate-800 dark:bg-blue-600 dark:hover:bg-blue-700"
              >
                Close
              </button>
            </div>
          </div>
        )}
      </>
    );
  }

  return null;
};
