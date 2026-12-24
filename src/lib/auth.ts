import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import {
  clearSavedWorkerSession,
  getSavedWorkerSession,
  isWorkerAuthOrigin,
  refreshWithWorker,
  signInWithWorker,
  WorkerSessionExpiredError,
} from './workerAuth';

export interface AppUser {
  uid: string;
  email: string | null;
  displayName: string | null;
  authMode: 'worker' | 'firebase';
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

void setPersistence(auth, browserLocalPersistence).catch(() => {
  // ignore in restricted environments
});

export const GOOGLE_DRIVE_SCOPES = ['https://www.googleapis.com/auth/drive.file'];

function createDriveProvider(options?: { loginHint?: string; forceAccountPicker?: boolean }) {
  const provider = new GoogleAuthProvider();
  GOOGLE_DRIVE_SCOPES.forEach((scope) => provider.addScope(scope));
  const params: Record<string, string> = {};
  if (options?.loginHint) {
    params.login_hint = options.loginHint;
  } else if (options?.forceAccountPicker !== false) {
    params.prompt = 'select_account';
  }
  if (Object.keys(params).length > 0) {
    provider.setCustomParameters(params);
  }
  return provider;
}

let isSigningIn = false;
// Short-lived Google Drive access token stays strictly in JS memory
let cachedAccessToken: string | null = null;
let refreshTimerId: number | null = null;
let activeAuthMode: 'worker' | 'firebase' = isWorkerAuthOrigin() ? 'worker' : 'firebase';

export function getAuthMode(): 'worker' | 'firebase' {
  return activeAuthMode;
}

function clearRefreshTimer(): void {
  if (refreshTimerId !== null) {
    window.clearTimeout(refreshTimerId);
    refreshTimerId = null;
  }
}

let tokenUpdatedListener: ((token: string, expiresIn: number) => void) | null = null;
export function setTokenUpdatedListener(
  cb: ((token: string, expiresIn: number) => void) | null
): void {
  tokenUpdatedListener = cb;
}

function scheduleWorkerRefresh(expiresInSec: number): void {
  clearRefreshTimer();
  // Silently mint a fresh Drive token 2 minutes before expiry (minimum 30s)
  const delayMs = Math.max(30_000, (expiresInSec - 120) * 1000);
  refreshTimerId = window.setTimeout(() => {
    void silentRefreshAccessToken().catch(() => {
      // will retry on next foreground/sync/401
    });
  }, delayMs);
}

function makeWorkerUser(email: string | null): AppUser {
  const normalized = (email || 'drive-user').toLowerCase();
  return {
    uid: `worker:${normalized}`,
    email,
    displayName: email ? email.split('@')[0] : null,
    authMode: 'worker',
  };
}

export const silentRefreshAccessToken = async (): Promise<string | null> => {
  if (activeAuthMode !== 'worker') return null;
  const refreshed = await refreshWithWorker();
  if (!refreshed) return null;
  cachedAccessToken = refreshed.accessToken;
  scheduleWorkerRefresh(refreshed.expiresIn);
  tokenUpdatedListener?.(refreshed.accessToken, refreshed.expiresIn);
  return refreshed.accessToken;
};

export const initAuth = (
  onAuthSuccess?: (user: AppUser, token: string) => void,
  onAuthFailure?: (user: AppUser | null) => void
): (() => void) => {
  if (isWorkerAuthOrigin()) {
    activeAuthMode = 'worker';
    let cancelled = false;
    const saved = getSavedWorkerSession();

    if (!saved) {
      queueMicrotask(() => {
        if (!cancelled) onAuthFailure?.(null);
      });
      return () => {
        cancelled = true;
      };
    }

    const workerUser = makeWorkerUser(saved.email);
    void (async () => {
      try {
        const refreshed = await refreshWithWorker();
        if (cancelled) return;
        if (refreshed?.accessToken) {
          cachedAccessToken = refreshed.accessToken;
          scheduleWorkerRefresh(refreshed.expiresIn);
          onAuthSuccess?.(makeWorkerUser(refreshed.email ?? saved.email), refreshed.accessToken);
        } else {
          onAuthFailure?.(null);
        }
      } catch (err) {
        if (cancelled) return;
        if (err instanceof WorkerSessionExpiredError) {
          // Saved refresh token was revoked; ask user to sign in once more
          onAuthFailure?.(null);
        } else {
          // Transient offline/network error: restore local encrypted cache without forcing logout
          onAuthFailure?.(workerUser);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }

  activeAuthMode = 'firebase';
  return onAuthStateChanged(auth, (fbUser) => {
    if (fbUser) {
      const appUser: AppUser = {
        uid: fbUser.uid,
        email: fbUser.email,
        displayName: fbUser.displayName,
        authMode: 'firebase',
      };
      if (cachedAccessToken) {
        onAuthSuccess?.(appUser, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(appUser);
      }
    } else {
      cachedAccessToken = null;
      onAuthFailure?.(null);
    }
  });
};

export const googleSignIn = async (options?: {
  loginHint?: string;
  forceAccountPicker?: boolean;
}): Promise<{ user: AppUser; accessToken: string }> => {
  if (isWorkerAuthOrigin()) {
    activeAuthMode = 'worker';
    try {
      isSigningIn = true;
      const result = await signInWithWorker(options);
      cachedAccessToken = result.accessToken;
      scheduleWorkerRefresh(result.expiresIn);
      return {
        user: makeWorkerUser(result.email),
        accessToken: result.accessToken,
      };
    } finally {
      isSigningIn = false;
    }
  }

  activeAuthMode = 'firebase';
  try {
    isSigningIn = true;
    const provider = createDriveProvider(options);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain a Google Drive session token. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    return {
      user: {
        uid: result.user.uid,
        email: result.user.email,
        displayName: result.user.displayName,
        authMode: 'firebase',
      },
      accessToken: cachedAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const clearCachedToken = (): void => {
  cachedAccessToken = null;
  clearRefreshTimer();
};

export const logout = async (): Promise<void> => {
  cachedAccessToken = null;
  clearRefreshTimer();
  clearSavedWorkerSession();
  try {
    await auth.signOut();
  } catch {
    // ignore if not signed into Firebase
  }
};
