export const AUTH_WORKER_URL =
  import.meta.env.VITE_AUTH_WORKER_URL || 'https://vaultlink-auth.dhbhojani12.workers.dev';

export const WORKER_ALLOWED_ORIGIN = 'https://dhbhojani12-create.github.io';

const SEALED_SESSION_KEY = 'vaultlink_sealed_session_v1';
const USER_EMAIL_KEY = 'vaultlink_worker_email_v1';
const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';

const OAUTH_SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.file';

interface GisCodeClient {
  requestCode: () => void;
}

interface GisCodeResponse {
  code?: string;
  error?: string;
  error_description?: string;
}

interface GisWindow extends Window {
  google?: {
    accounts?: {
      oauth2?: {
        initCodeClient: (config: {
          client_id: string;
          scope: string;
          ux_mode: 'popup';
          select_account?: boolean;
          login_hint?: string;
          prompt?: string;
          access_type?: 'offline';
          callback: (response: GisCodeResponse) => void;
          error_callback?: (err: { type?: string; message?: string }) => void;
        }) => GisCodeClient;
      };
    };
  };
}

let cachedWorkerConfig: { clientId: string; ready: boolean } | null = null;
let gisLoadPromise: Promise<void> | null = null;

export function isWorkerAuthOrigin(): boolean {
  if (typeof window === 'undefined') return false;
  return window.location.origin === WORKER_ALLOWED_ORIGIN;
}

export function getSavedWorkerSession(): { sealedSession: string; email: string | null } | null {
  try {
    const sealedSession = localStorage.getItem(SEALED_SESSION_KEY);
    if (!sealedSession) return null;
    const email = localStorage.getItem(USER_EMAIL_KEY);
    return { sealedSession, email };
  } catch {
    return null;
  }
}

export function clearSavedWorkerSession(): void {
  try {
    localStorage.removeItem(SEALED_SESSION_KEY);
    localStorage.removeItem(USER_EMAIL_KEY);
  } catch {
    // ignore storage errors
  }
}

function saveWorkerSession(sealedSession: string, email: string | null): void {
  try {
    localStorage.setItem(SEALED_SESSION_KEY, sealedSession);
    if (email) {
      localStorage.setItem(USER_EMAIL_KEY, email);
    }
  } catch {
    // ignore storage errors
  }
}

export async function fetchWorkerConfig(): Promise<{ clientId: string; ready: boolean }> {
  if (cachedWorkerConfig?.ready) return cachedWorkerConfig;
  const res = await fetch(`${AUTH_WORKER_URL}/config`, {
    method: 'GET',
    cache: 'no-store',
  });
  if (!res.ok) {
    throw new Error(`Auth server returned ${res.status}.`);
  }
  const data = (await res.json()) as { clientId?: string | null; ready?: boolean };
  if (!data.ready || !data.clientId) {
    throw new Error('Cloudflare auth server is not fully configured yet.');
  }
  cachedWorkerConfig = { clientId: data.clientId, ready: true };
  return cachedWorkerConfig;
}

function loadGisScript(): Promise<void> {
  const win = window as GisWindow;
  if (win.google?.accounts?.oauth2?.initCodeClient) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector(`script[src="${GIS_SCRIPT_URL}"]`);
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => {
        gisLoadPromise = null;
        reject(new Error('Could not load Google sign-in script. Check your internet connection.'));
      }, { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Could not load Google sign-in script. Check your internet connection.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export async function signInWithWorker(options?: {
  loginHint?: string;
  forceAccountPicker?: boolean;
}): Promise<{ accessToken: string; expiresIn: number; email: string }> {
  const [config] = await Promise.all([fetchWorkerConfig(), loadGisScript()]);

  const win = window as GisWindow;
  const oauth2 = win.google?.accounts?.oauth2;
  if (!oauth2?.initCodeClient) {
    throw new Error('Google sign-in failed to initialize.');
  }

  const code = await new Promise<string>((resolve, reject) => {
    const client = oauth2.initCodeClient({
      client_id: config.clientId,
      scope: OAUTH_SCOPES,
      ux_mode: 'popup',
      access_type: 'offline',
      prompt: 'consent',
      select_account: options?.forceAccountPicker !== false && !options?.loginHint,
      login_hint: options?.loginHint,
      callback: (response) => {
        if (response.error) {
          if (response.error === 'access_denied') {
            reject(Object.assign(new Error('Google access was denied.'), { code: 'auth/popup-closed-by-user' }));
            return;
          }
          reject(new Error(response.error_description || response.error));
          return;
        }
        if (!response.code) {
          reject(new Error('Google did not return an authorization code.'));
          return;
        }
        resolve(response.code);
      },
      error_callback: (err) => {
        if (err?.type === 'popup_closed') {
          reject(Object.assign(new Error('Sign-in popup closed.'), { code: 'auth/popup-closed-by-user' }));
        } else if (err?.type === 'popup_failed_to_open') {
          reject(Object.assign(new Error('Browser blocked sign-in popup.'), { code: 'auth/popup-blocked' }));
        } else {
          reject(new Error(err?.message || 'Google sign-in popup failed.'));
        }
      },
    });
    client.requestCode();
  });

  const exchangeRes = await fetch(`${AUTH_WORKER_URL}/exchange`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ code }),
  });

  const payload = (await exchangeRes.json().catch(() => ({}))) as {
    accessToken?: string;
    expiresIn?: number;
    email?: string;
    session?: string;
    error?: string;
  };

  if (!exchangeRes.ok || !payload.accessToken || !payload.session || !payload.email) {
    throw new Error(
      payload.error === 'no_refresh_token'
        ? 'Google did not issue an offline refresh token. Please allow consent and try again.'
        : payload.error
          ? `Sign-in server error: ${payload.error}`
          : 'Could not complete sign-in with Cloudflare Worker.'
    );
  }

  saveWorkerSession(payload.session, payload.email);

  return {
    accessToken: payload.accessToken,
    expiresIn: typeof payload.expiresIn === 'number' ? payload.expiresIn : 3500,
    email: payload.email,
  };
}

export class WorkerSessionExpiredError extends Error {
  constructor(message = 'Your saved Google Drive session expired. Please sign in once more.') {
    super(message);
    this.name = 'WorkerSessionExpiredError';
  }
}

export async function refreshWithWorker(): Promise<{
  accessToken: string;
  expiresIn: number;
  email: string | null;
} | null> {
  const saved = getSavedWorkerSession();
  if (!saved) return null;

  const res = await fetch(`${AUTH_WORKER_URL}/refresh`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    cache: 'no-store',
    body: JSON.stringify({ session: saved.sealedSession }),
  });

  if (res.status === 401 || res.status === 400) {
    clearSavedWorkerSession();
    throw new WorkerSessionExpiredError();
  }

  if (!res.ok) {
    throw new Error(`Refresh server returned ${res.status}.`);
  }

  const data = (await res.json()) as {
    accessToken?: string;
    expiresIn?: number;
  };
  if (!data.accessToken) {
    throw new Error('Refresh response did not include an access token.');
  }

  return {
    accessToken: data.accessToken,
    expiresIn: typeof data.expiresIn === 'number' ? data.expiresIn : 3500,
    email: saved.email,
  };
}
