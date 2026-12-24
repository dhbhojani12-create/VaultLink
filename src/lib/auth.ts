import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  setPersistence,
  signInWithPopup,
  User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

// Explicitly persist Firebase user session across refreshes & PWA relaunches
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
let cachedAccessToken: string | null = null;

// Google's access token lasts about 1 hour. Keep it until then so a refresh
// or reopen does not ask for Reconnect again.
const TOKEN_KEY = 'vaultlink.driveToken';
const TOKEN_LIFETIME_MS = 55 * 60 * 1000;

function saveToken(uid: string, token: string) {
  try {
    localStorage.setItem(TOKEN_KEY, JSON.stringify({ uid, token, expiresAt: Date.now() + TOKEN_LIFETIME_MS }));
  } catch {
    // storage unavailable: token stays in memory only
  }
}

function removeSavedToken() {
  try {
    localStorage.removeItem(TOKEN_KEY);
  } catch {
    // ignore
  }
}

export const restoreAccessToken = (uid: string): string | null => {
  try {
    const saved = JSON.parse(localStorage.getItem(TOKEN_KEY) ?? 'null');
    if (saved && saved.uid === uid && saved.expiresAt > Date.now()) {
      cachedAccessToken = saved.token;
      return saved.token;
    }
  } catch {
    // ignore unreadable value
  }
  return null;
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: (user: User | null) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthFailure?.(user);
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
}): Promise<{ user: User; accessToken: string }> => {
  try {
    isSigningIn = true;
    const provider = createDriveProvider(options);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Could not obtain a Google Drive session token. Please try signing in again.');
    }
    cachedAccessToken = credential.accessToken;
    saveToken(result.user.uid, cachedAccessToken);
    return { user: result.user, accessToken: cachedAccessToken };
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const clearCachedToken = (): void => {
  cachedAccessToken = null;
  removeSavedToken();
};

export const logout = async (): Promise<void> => {
  cachedAccessToken = null;
  removeSavedToken();
  await auth.signOut();
};
