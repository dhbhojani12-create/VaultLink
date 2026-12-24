import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeftRight,
  Download,
  Lock,
  LogOut,
  MonitorSmartphone,
  RefreshCw,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import type {
  ActiveTransferTask,
  AppSection,
  DriveStorageQuota,
  PairedDevice,
  SyncIntervalSeconds,
  VaultIndexPayload,
  VaultMeta,
  VaultTransferItem,
} from './types';
import {
  type AppUser,
  clearCachedToken,
  getAuthMode,
  googleSignIn,
  initAuth,
  logout,
  setTokenUpdatedListener,
  silentRefreshAccessToken,
} from './lib/auth';
import {
  clearPersistedVaultKey,
  decryptFilePayload,
  decryptIndex,
  encryptFilePayload,
  encryptIndex,
  loadPersistedVaultKey,
  MAX_FILE_SIZE_BYTES,
  verifyStoredKey,
} from './lib/crypto';
import {
  createVaultFolder,
  deleteDriveFile,
  downloadDriveFile,
  DriveAuthError,
  findFileInFolder,
  findVaultFolder,
  getDriveStorageQuota,
  listVaultFiles,
  readVaultMeta,
  uploadBlobMultipart,
  VAULT_INDEX_FILENAME,
  writeVaultMeta,
} from './lib/drive';
import {
  formatBytes,
  getOrCreateLocalDeviceIdentity,
  safeDownloadBlob,
  updateLocalDeviceName,
} from './lib/device';
import {
  peekSharedPayloads,
  removeSharedPayload,
} from './lib/shareInbox';
import {
  clearVaultCache,
  loadVaultCache,
  saveVaultCache,
} from './lib/vaultCache';
import { SignedOutLanding } from './components/SignedOutLanding';
import { VaultSetup } from './components/VaultSetup';
import { TransfersView } from './components/TransfersView';
import { DevicesView } from './components/DevicesView';
import { SecurityView } from './components/SecurityView';
import { InstallView } from './components/InstallView';
import { ConfirmModal } from './components/ConfirmModal';
import { OfflineIndicator } from './components/OfflineIndicator';
import { PWAInstallButton } from './components/PWAInstallButton';

type ConfirmState =
  | { kind: 'delete-items'; items: VaultTransferItem[] }
  | { kind: 'remove-device'; device: PairedDevice }
  | { kind: 'wipe-vault' }
  | null;

const THEME_KEY = 'vaultlink_theme';
const SYNC_INTERVAL_KEY = 'vaultlink_sync_interval';

export default function App() {
  // Theme state synced with <html class="dark">
  const [darkMode, setDarkMode] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(THEME_KEY);
      if (saved === 'dark') return true;
      if (saved === 'light') return false;
      return window.matchMedia?.('(prefers-color-scheme: dark)').matches ?? false;
    } catch {
      return false;
    }
  });

  useEffect(() => {
    const root = document.documentElement;
    if (darkMode) root.classList.add('dark');
    else root.classList.remove('dark');
    try {
      localStorage.setItem(THEME_KEY, darkMode ? 'dark' : 'light');
    } catch {
      // ignore
    }
  }, [darkMode]);

  const [syncInterval, setSyncInterval] = useState<SyncIntervalSeconds>(() => {
    try {
      const saved = Number(localStorage.getItem(SYNC_INTERVAL_KEY));
      if (saved === 0 || saved === 10 || saved === 15 || saved === 30) return saved;
    } catch {
      // ignore
    }
    return 15;
  });

  const handleChangeSyncInterval = (val: SyncIntervalSeconds) => {
    setSyncInterval(val);
    try {
      localStorage.setItem(SYNC_INTERVAL_KEY, String(val));
    } catch {
      // ignore
    }
  };

  // Auth state (access token kept strictly in memory)
  const [isCheckingAuth, setIsCheckingAuth] = useState(true);
  const [needsAuth, setNeedsAuth] = useState(true);
  const [user, setUser] = useState<AppUser | null>(null);
  const [previousUserEmail, setPreviousUserEmail] = useState<string | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [authNotice, setAuthNotice] = useState<string | null>(null);

  // Vault / Drive state
  const [vaultStage, setVaultStage] = useState<'checking' | 'create' | 'unlock' | 'ready'>('checking');
  const [folderId, setFolderId] = useState<string | null>(null);
  const [metaFileId, setMetaFileId] = useState<string | null>(null);
  const [indexFileId, setIndexFileId] = useState<string | null>(null);
  const [vaultMeta, setVaultMeta] = useState<VaultMeta | null>(null);
  const [vaultKey, setVaultKey] = useState<CryptoKey | null>(null);
  const [items, setItems] = useState<VaultTransferItem[]>([]);
  const [devices, setDevices] = useState<PairedDevice[]>([]);
  const [storageQuota, setStorageQuota] = useState<DriveStorageQuota | null>(null);

  // Workspace UI state
  const [section, setSection] = useState<AppSection>('transfers');
  const [isSyncing, setIsSyncing] = useState(false);
  const [isLoadingIndex, setIsLoadingIndex] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<string | null>(null);
  const [toast, setToast] = useState<{ kind: 'info' | 'error'; message: string } | null>(null);
  const [activeTasks, setActiveTasks] = useState<ActiveTransferTask[]>([]);
  const [confirmState, setConfirmState] = useState<ConfirmState>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [needsReauthBanner, setNeedsReauthBanner] = useState(false);
  const [pendingShareCount, setPendingShareCount] = useState(0);
  const [isWindowDragging, setIsWindowDragging] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const abortControllersRef = useRef<Map<string, AbortController>>(new Map());
  const localDeviceRef = useRef(getOrCreateLocalDeviceIdentity());
  const toastTimerRef = useRef<number | null>(null);
  const syncingRef = useRef(false);
  const drainingSharesRef = useRef(false);
  const userRef = useRef<AppUser | null>(null);
  const metaRef = useRef<VaultMeta | null>(null);
  const metaFileIdRef = useRef<string | null>(null);
  const bootstrapVaultRef = useRef<((accessToken: string) => Promise<void>) | null>(null);
  const refreshing401Ref = useRef(false);
  const windowDragDepthRef = useRef(0);
  const handleUploadFilesRef = useRef<((files: File[]) => Promise<void>) | null>(null);

  useEffect(() => {
    userRef.current = user;
  }, [user]);
  useEffect(() => {
    metaRef.current = vaultMeta;
  }, [vaultMeta]);
  useEffect(() => {
    metaFileIdRef.current = metaFileId;
  }, [metaFileId]);

  const showToast = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    setToast({ message, kind });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 4200);
  }, []);

  const handleAuthError = useCallback((err: unknown): boolean => {
    if (err instanceof DriveAuthError) {
      if (getAuthMode() === 'worker' && !refreshing401Ref.current) {
        refreshing401Ref.current = true;
        void silentRefreshAccessToken()
          .then((freshToken) => {
            if (freshToken) {
              setToken(freshToken);
              setNeedsReauthBanner(false);
            } else {
              clearCachedToken();
              setToken(null);
              setNeedsReauthBanner(true);
            }
          })
          .catch(() => {
            clearCachedToken();
            setToken(null);
            setNeedsReauthBanner(true);
            showToast('Google Drive session expired. Reconnect to keep syncing.', 'error');
          })
          .finally(() => {
            refreshing401Ref.current = false;
          });
        return true;
      }

      clearCachedToken();
      setToken(null);
      setNeedsReauthBanner(true);
      showToast('Google Drive session expired. Reconnect to keep syncing.', 'error');
      return true;
    }
    return false;
  }, [showToast]);

  // Listen to background silent token refreshes from the Cloudflare Worker
  useEffect(() => {
    setTokenUpdatedListener((freshToken) => {
      setToken(freshToken);
      setNeedsReauthBanner(false);
    });
    return () => setTokenUpdatedListener(null);
  }, []);

  // Listen to Auth state (Cloudflare Worker silent refresh on GitHub Pages, Firebase Auth elsewhere)
  useEffect(() => {
    const unsubscribe = initAuth(
      (signedInUser, accessToken) => {
        userRef.current = signedInUser;
        setUser(signedInUser);
        setPreviousUserEmail(signedInUser.email);
        setToken(accessToken);
        setNeedsAuth(false);
        setNeedsReauthBanner(false);
        setIsCheckingAuth(false);
        if (bootstrapVaultRef.current) {
          void bootstrapVaultRef.current(accessToken);
        }
      },
      (existingUser) => {
        setUser(existingUser);
        setPreviousUserEmail(existingUser?.email ?? null);
        setToken(null);

        if (!existingUser) {
          setNeedsAuth(true);
          setIsCheckingAuth(false);
          return;
        }

        // Firebase session persisted across refresh: restore real encrypted workspace from IndexedDB
        // so the user isn't kicked back to the marketing landing page every refresh.
        void (async () => {
          try {
            const cached = await loadVaultCache(existingUser.uid);
            if (cached?.meta && cached.folderId) {
              const savedKey = await loadPersistedVaultKey(cached.meta.vaultId);
              if (savedKey && (await verifyStoredKey(savedKey, cached.meta))) {
                setFolderId(cached.folderId);
                setMetaFileId(cached.metaFileId);
                setIndexFileId(cached.indexFileId);
                setVaultMeta(cached.meta);
                setVaultKey(savedKey);
                setLastSyncedAt(cached.lastSyncedAt);

                if (cached.encryptedIndex) {
                  try {
                    const decrypted = await decryptIndex(savedKey, cached.encryptedIndex);
                    setItems(
                      [...decrypted.items].sort(
                        (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
                      )
                    );
                    setDevices(decrypted.devices);
                  } catch {
                    // ignore corrupted local cache; live sync will overwrite
                  }
                }

                setVaultStage('ready');
                setNeedsAuth(false);
                setNeedsReauthBanner(true);
                setIsCheckingAuth(false);
                return;
              }
            }
          } catch {
            // fall through to auth gate
          }
          setNeedsAuth(true);
          setIsCheckingAuth(false);
        })();
      }
    );
    return unsubscribe;
  }, []);

  // Read & decrypt latest vault index from Google Drive
  const readLatestIndex = useCallback(
    async (
      accessToken: string,
      activeFolderId: string,
      key: CryptoKey
    ): Promise<{ indexFileId: string | null; payload: VaultIndexPayload }> => {
      const existing = await findFileInFolder(accessToken, activeFolderId, VAULT_INDEX_FILENAME);
      if (!existing) {
        return {
          indexFileId: null,
          payload: {
            version: 1,
            updatedAt: new Date().toISOString(),
            items: [],
            devices: [],
          },
        };
      }
      const rawBuf = await downloadDriveFile(accessToken, existing.id);
      const payload = await decryptIndex(key, rawBuf);
      const activeUid = userRef.current?.uid;
      const activeMeta = metaRef.current;
      if (activeUid && activeMeta) {
        void saveVaultCache({
          uid: activeUid,
          folderId: activeFolderId,
          metaFileId: metaFileIdRef.current,
          indexFileId: existing.id,
          meta: activeMeta,
          encryptedIndex: rawBuf,
          lastSyncedAt: new Date().toISOString(),
        });
      }
      return { indexFileId: existing.id, payload };
    },
    []
  );

  // Encrypt & write updated vault index to Google Drive
  const writeIndexPayload = useCallback(
    async (
      accessToken: string,
      activeFolderId: string,
      key: CryptoKey,
      payload: VaultIndexPayload,
      existingIdxId: string | null
    ): Promise<string> => {
      const updatedPayload: VaultIndexPayload = {
        ...payload,
        updatedAt: new Date().toISOString(),
      };
      const encBlob = await encryptIndex(key, updatedPayload);
      const newFileId = await uploadBlobMultipart(accessToken, {
        folderId: activeFolderId,
        name: VAULT_INDEX_FILENAME,
        mimeType: 'application/octet-stream',
        blob: encBlob,
        existingFileId: existingIdxId,
      });
      const syncedIso = new Date().toISOString();
      setIndexFileId(newFileId);
      setItems(
        [...updatedPayload.items].sort(
          (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
        )
      );
      setDevices(updatedPayload.devices);
      setLastSyncedAt(syncedIso);
      const activeUid = userRef.current?.uid;
      const activeMeta = metaRef.current;
      if (activeUid && activeMeta) {
        const encBuf = await encBlob.arrayBuffer();
        void saveVaultCache({
          uid: activeUid,
          folderId: activeFolderId,
          metaFileId: metaFileIdRef.current,
          indexFileId: newFileId,
          meta: activeMeta,
          encryptedIndex: encBuf,
          lastSyncedAt: syncedIso,
        });
      }
      return newFileId;
    },
    []
  );

  // Sync vault index + optional device heartbeat + storage quota
  const syncNow = useCallback(
    async (options?: {
      tokenOverride?: string;
      folderOverride?: string;
      keyOverride?: CryptoKey;
      sendHeartbeat?: boolean;
      silent?: boolean;
    }) => {
      const activeToken = options?.tokenOverride ?? token;
      const activeFolder = options?.folderOverride ?? folderId;
      const activeKey = options?.keyOverride ?? vaultKey;
      if (!activeToken || !activeFolder || !activeKey || syncingRef.current) return;

      syncingRef.current = true;
      if (!options?.silent) setIsSyncing(true);

      try {
        const [{ indexFileId: foundIdxId, payload }, quota] = await Promise.all([
          readLatestIndex(activeToken, activeFolder, activeKey),
          getDriveStorageQuota(activeToken).catch(() => null),
        ]);

        if (quota) setStorageQuota(quota);
        setIndexFileId(foundIdxId);

        const local = localDeviceRef.current;
        const nowIso = new Date().toISOString();
        const existingDevice = payload.devices.find((d) => d.deviceId === local.deviceId);
        const lastSeenAgeMs = existingDevice
          ? Date.now() - new Date(existingDevice.lastSeen).getTime()
          : Infinity;

        const shouldUpdateHeartbeat =
          options?.sendHeartbeat || !existingDevice || lastSeenAgeMs > 55_000;

        if (shouldUpdateHeartbeat) {
          const nextDevices: PairedDevice[] = existingDevice
            ? payload.devices.map((d) =>
                d.deviceId === local.deviceId
                  ? { ...d, name: local.name, platform: local.platform, lastSeen: nowIso }
                  : d
              )
            : [
                ...payload.devices,
                {
                  deviceId: local.deviceId,
                  name: local.name,
                  platform: local.platform,
                  pairedAt: local.pairedAt,
                  lastSeen: nowIso,
                },
              ];

          await writeIndexPayload(
            activeToken,
            activeFolder,
            activeKey,
            { ...payload, devices: nextDevices },
            foundIdxId
          );
        } else {
          setItems(
            [...payload.items].sort(
              (a, b) => new Date(b.uploadedAt).getTime() - new Date(a.uploadedAt).getTime()
            )
          );
          setDevices(payload.devices);
          setLastSyncedAt(nowIso);
        }
        setNeedsReauthBanner(false);
      } catch (err) {
        if (!handleAuthError(err) && !options?.silent) {
          showToast(err instanceof Error ? err.message : 'Sync failed. Will retry automatically.', 'error');
        }
      } finally {
        syncingRef.current = false;
        setIsSyncing(false);
        setIsLoadingIndex(false);
      }
    },
    [token, folderId, vaultKey, readLatestIndex, writeIndexPayload, handleAuthError, showToast]
  );

  // Bootstrap Drive vault immediately after sign-in
  const bootstrapVault = useCallback(
    async (accessToken: string) => {
      setVaultStage('checking');
      try {
        const existingFolder = await findVaultFolder(accessToken);
        if (!existingFolder) {
          setFolderId(null);
          setVaultMeta(null);
          setVaultStage('create');
          return;
        }
        setFolderId(existingFolder);

        const metaResult = await readVaultMeta(accessToken, existingFolder);
        if (!metaResult) {
          setVaultMeta(null);
          setMetaFileId(null);
          setVaultStage('create');
          return;
        }

        setMetaFileId(metaResult.fileId);
        metaFileIdRef.current = metaResult.fileId;
        setVaultMeta(metaResult.meta);
        metaRef.current = metaResult.meta;

        // One-time setup: auto-unlock if this device already holds a valid non-extractable key
        const savedKey = await loadPersistedVaultKey(metaResult.meta.vaultId);
        if (savedKey && (await verifyStoredKey(savedKey, metaResult.meta))) {
          setVaultKey(savedKey);
          setVaultStage('ready');
          setIsLoadingIndex(true);
          await syncNow({
            tokenOverride: accessToken,
            folderOverride: existingFolder,
            keyOverride: savedKey,
            sendHeartbeat: true,
          });
          return;
        }

        setVaultStage('unlock');
      } catch (err) {
        if (!handleAuthError(err)) {
          showToast(err instanceof Error ? err.message : 'Could not access Google Drive.', 'error');
          setVaultStage('unlock');
        }
      }
    },
    [syncNow, handleAuthError, showToast]
  );

  useEffect(() => {
    bootstrapVaultRef.current = bootstrapVault;
  }, [bootstrapVault]);

  // Retry silent Worker refresh if the app resumed while offline
  useEffect(() => {
    const handleReconnectRefresh = () => {
      if (getAuthMode() === 'worker' && !token && navigator.onLine) {
        void silentRefreshAccessToken().catch(() => {
          // keep cached workspace visible
        });
      }
    };
    const handleVisibilityReconnect = () => {
      if (document.visibilityState === 'visible') {
        handleReconnectRefresh();
      }
    };
    window.addEventListener('online', handleReconnectRefresh);
    document.addEventListener('visibilitychange', handleVisibilityReconnect);
    return () => {
      window.removeEventListener('online', handleReconnectRefresh);
      document.removeEventListener('visibilitychange', handleVisibilityReconnect);
    };
  }, [token]);

  // Continuous polling + visibility sync when vault is unlocked & ready
  useEffect(() => {
    if (vaultStage !== 'ready' || !token || !folderId || !vaultKey) return;

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void syncNow({ silent: true });
      }
    };
    const handleOnline = () => {
      void syncNow({ silent: true });
    };

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('online', handleOnline);

    let timer: number | undefined;
    if (syncInterval > 0) {
      timer = window.setInterval(() => {
        if (document.visibilityState === 'visible' && navigator.onLine) {
          void syncNow({ silent: true });
        }
      }, syncInterval * 1000);
    }

    return () => {
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('online', handleOnline);
      if (timer) window.clearInterval(timer);
    };
  }, [vaultStage, token, folderId, vaultKey, syncInterval, syncNow]);

  // Sign-in handler
  const handleLogin = async () => {
    setIsLoggingIn(true);
    setAuthNotice(null);
    try {
      const hintEmail = previousUserEmail || user?.email || undefined;
      const result = await googleSignIn(
        hintEmail ? { loginHint: hintEmail, forceAccountPicker: false } : { forceAccountPicker: true }
      );
      setUser(result.user);
      setPreviousUserEmail(result.user.email);
      setToken(result.accessToken);
      setNeedsAuth(false);
      setNeedsReauthBanner(false);

      // If vault is already unlocked in memory (e.g. token expired or page refreshed), just sync
      if (vaultStage === 'ready' && folderId && vaultKey) {
        await syncNow({ tokenOverride: result.accessToken, sendHeartbeat: true });
      } else {
        await bootstrapVault(result.accessToken);
      }
    } catch (err) {
      console.error('Sign-in failed:', err);
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/unauthorized-domain') {
        const host = typeof window !== 'undefined' ? window.location.hostname : 'this domain';
        setAuthNotice(
          `This domain (${host}) is not authorized for Google sign-in yet. Add "${host}" in Firebase Console → Authentication → Settings → Authorized domains, then try again.`
        );
      } else if (code === 'auth/popup-closed-by-user') {
        setAuthNotice('Sign-in pop-up was closed before finishing. Click Sign in with Google to try again.');
      } else if (code === 'auth/popup-blocked') {
        setAuthNotice('Your browser blocked the Google sign-in pop-up. Please allow pop-ups for this site and try again.');
      } else {
        setAuthNotice(
          err instanceof Error && err.message
            ? `Sign-in failed: ${err.message}`
            : 'Sign-in was cancelled or blocked. Please allow pop-ups and try again.'
        );
      }
    } finally {
      setIsLoggingIn(false);
    }
  };

  const handleLogout = async () => {
    const uid = user?.uid;
    await logout();
    await clearVaultCache(uid);
    setToken(null);
    setUser(null);
    setNeedsAuth(true);
    setNeedsReauthBanner(false);
    setVaultKey(null);
    setVaultStage('checking');
    setItems([]);
    setDevices([]);
    setFolderId(null);
    setMetaFileId(null);
    setIndexFileId(null);
  };

  const handleVaultReady = async (args: {
    key: CryptoKey;
    meta: VaultMeta;
    deviceName: string;
    isNewVault: boolean;
  }) => {
    if (!token) {
      showToast('Please reconnect Google Drive first.', 'error');
      return;
    }

    localDeviceRef.current = updateLocalDeviceName(args.deviceName);
    let activeFolder = folderId;
    if (!activeFolder) {
      activeFolder = await createVaultFolder(token);
      setFolderId(activeFolder);
    }

    if (args.isNewVault) {
      const createdMetaId = await writeVaultMeta(token, activeFolder, args.meta, metaFileId);
      metaFileIdRef.current = createdMetaId;
      metaRef.current = args.meta;
      setMetaFileId(createdMetaId);
      setVaultMeta(args.meta);
      setVaultKey(args.key);

      const initialPayload: VaultIndexPayload = {
        version: 1,
        updatedAt: new Date().toISOString(),
        items: [],
        devices: [
          {
            deviceId: localDeviceRef.current.deviceId,
            name: localDeviceRef.current.name,
            platform: localDeviceRef.current.platform,
            pairedAt: localDeviceRef.current.pairedAt,
            lastSeen: new Date().toISOString(),
          },
        ],
      };
      await writeIndexPayload(token, activeFolder, args.key, initialPayload, null);
      setVaultStage('ready');
      showToast('Encrypted vault created in Google Drive.');
    } else {
      metaRef.current = args.meta;
      setVaultMeta(args.meta);
      setVaultKey(args.key);
      setVaultStage('ready');
      setIsLoadingIndex(true);
      await syncNow({
        tokenOverride: token,
        folderOverride: activeFolder,
        keyOverride: args.key,
        sendHeartbeat: true,
      });
      showToast('Device paired and synced.');
    }
  };

  const updateTask = (taskId: string, patch: Partial<ActiveTransferTask>) => {
    setActiveTasks((prev) => prev.map((t) => (t.id === taskId ? { ...t, ...patch } : t)));
  };

  const removeTaskLater = (taskId: string, delayMs = 2600) => {
    window.setTimeout(() => {
      setActiveTasks((prev) => prev.filter((t) => t.id !== taskId));
    }, delayMs);
  };

  const handleCancelTask = (taskId: string) => {
    const ctrl = abortControllersRef.current.get(taskId);
    if (ctrl) {
      ctrl.abort();
      abortControllersRef.current.delete(taskId);
    }
  };

  // Upload multiple files with true AES-256-GCM encryption before transfer
  const handleUploadFiles = async (files: File[]) => {
    if (!token || !folderId || !vaultKey) {
      showToast('Reconnect Google Drive to upload files.', 'error');
      return;
    }

    const oversized = files.filter((f) => f.size > MAX_FILE_SIZE_BYTES);
    if (oversized.length > 0) {
      showToast(`${oversized[0].name} exceeds the 150 MB in-browser encryption limit.`, 'error');
    }
    const validFiles = files.filter((f) => f.size <= MAX_FILE_SIZE_BYTES);
    if (validFiles.length === 0) return;

    for (const file of validFiles) {
      const taskId = crypto.randomUUID();
      const ctrl = new AbortController();
      abortControllersRef.current.set(taskId, ctrl);

      setActiveTasks((prev) => [
        {
          id: taskId,
          direction: 'upload',
          name: file.name,
          size: file.size,
          progress: 5,
          stage: 'encrypting',
        },
        ...prev,
      ]);

      try {
        const buffer = await file.arrayBuffer();
        const { blob, sha256 } = await encryptFilePayload(vaultKey, buffer, {
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          kind: 'file',
        });

        updateTask(taskId, { stage: 'uploading', progress: 10 });

        const opaqueDriveName = `${crypto.randomUUID()}.vlenc`;
        const uploadedDriveFileId = await uploadBlobMultipart(token, {
          folderId,
          name: opaqueDriveName,
          mimeType: 'application/octet-stream',
          blob,
          signal: ctrl.signal,
          onProgress: (pct, speed) => {
            updateTask(taskId, { progress: pct, speedBytesPerSec: speed });
          },
        });

        // Merge into latest Drive index to avoid clobbering concurrent Android/Windows sends
        const { indexFileId: latestIdxId, payload } = await readLatestIndex(token, folderId, vaultKey);
        const newItem: VaultTransferItem = {
          id: crypto.randomUUID(),
          driveFileId: uploadedDriveFileId,
          kind: 'file',
          name: file.name,
          mimeType: file.type || 'application/octet-stream',
          size: file.size,
          sha256,
          senderDeviceId: localDeviceRef.current.deviceId,
          senderDeviceName: localDeviceRef.current.name,
          senderPlatform: localDeviceRef.current.platform,
          uploadedAt: new Date().toISOString(),
        };

        await writeIndexPayload(
          token,
          folderId,
          vaultKey,
          { ...payload, items: [newItem, ...payload.items] },
          latestIdxId
        );

        updateTask(taskId, { stage: 'done', progress: 100 });
        removeTaskLater(taskId);
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          updateTask(taskId, { stage: 'cancelled', progress: 0 });
          removeTaskLater(taskId, 1500);
        } else if (!handleAuthError(err)) {
          updateTask(taskId, {
            stage: 'error',
            error: err instanceof Error ? err.message : 'Upload failed',
          });
          removeTaskLater(taskId, 5000);
        }
      } finally {
        abortControllersRef.current.delete(taskId);
      }
    }
  };

  // Send quick encrypted note / clipboard text
  const handleSendNote = async (title: string, text: string) => {
    if (!token || !folderId || !vaultKey) {
      showToast('Reconnect Google Drive to send notes.', 'error');
      return;
    }

    const encoded = new TextEncoder().encode(text);
    const taskId = crypto.randomUUID();
    setActiveTasks((prev) => [
      {
        id: taskId,
        direction: 'upload',
        name: title,
        size: encoded.byteLength,
        progress: 20,
        stage: 'encrypting',
      },
      ...prev,
    ]);

    try {
      const { blob, sha256 } = await encryptFilePayload(vaultKey, encoded.buffer, {
        name: title,
        mimeType: 'text/plain;charset=utf-8',
        size: encoded.byteLength,
        kind: 'note',
      });

      updateTask(taskId, { stage: 'uploading', progress: 50 });
      const uploadedDriveFileId = await uploadBlobMultipart(token, {
        folderId,
        name: `${crypto.randomUUID()}.vlenc`,
        mimeType: 'application/octet-stream',
        blob,
        onProgress: (pct) => updateTask(taskId, { progress: pct }),
      });

      const { indexFileId: latestIdxId, payload } = await readLatestIndex(token, folderId, vaultKey);
      const previewSnippet = text.replace(/\s+/g, ' ').trim().slice(0, 96);
      const newItem: VaultTransferItem = {
        id: crypto.randomUUID(),
        driveFileId: uploadedDriveFileId,
        kind: 'note',
        name: title,
        mimeType: 'text/plain;charset=utf-8',
        size: encoded.byteLength,
        sha256,
        senderDeviceId: localDeviceRef.current.deviceId,
        senderDeviceName: localDeviceRef.current.name,
        senderPlatform: localDeviceRef.current.platform,
        uploadedAt: new Date().toISOString(),
        notePreview: previewSnippet,
      };

      await writeIndexPayload(
        token,
        folderId,
        vaultKey,
        { ...payload, items: [newItem, ...payload.items] },
        latestIdxId
      );

      updateTask(taskId, { stage: 'done', progress: 100 });
      removeTaskLater(taskId);
      showToast('Encrypted note sent.');
    } catch (err) {
      if (!handleAuthError(err)) {
        updateTask(taskId, {
          stage: 'error',
          error: err instanceof Error ? err.message : 'Failed to send note',
        });
        removeTaskLater(taskId, 4500);
      }
    }
  };

  // Download + decrypt + SHA-256 verify
  const handleDownloadItem = async (item: VaultTransferItem) => {
    if (!token || !vaultKey) {
      showToast('Reconnect Google Drive to download files.', 'error');
      return;
    }

    const taskId = crypto.randomUUID();
    const ctrl = new AbortController();
    abortControllersRef.current.set(taskId, ctrl);

    setActiveTasks((prev) => [
      {
        id: taskId,
        direction: 'download',
        name: item.name,
        size: item.size,
        progress: 5,
        stage: 'downloading',
      },
      ...prev,
    ]);

    try {
      const encryptedBuf = await downloadDriveFile(token, item.driveFileId, {
        expectedSize: item.size + 2048,
        signal: ctrl.signal,
        onProgress: (pct, speed) => updateTask(taskId, { progress: pct, speedBytesPerSec: speed }),
      });

      updateTask(taskId, { stage: 'decrypting', progress: 96 });
      const { data, header } = await decryptFilePayload(vaultKey, encryptedBuf);

      updateTask(taskId, { stage: 'done', progress: 100 });
      const filename =
        item.kind === 'note' && !header.name.endsWith('.txt') ? `${header.name}.txt` : header.name;
      safeDownloadBlob(new Blob([data], { type: header.mimeType }), filename);
      removeTaskLater(taskId);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        updateTask(taskId, { stage: 'cancelled', progress: 0 });
        removeTaskLater(taskId, 1500);
      } else if (!handleAuthError(err)) {
        updateTask(taskId, {
          stage: 'error',
          error: err instanceof Error ? err.message : 'Download failed',
        });
        removeTaskLater(taskId, 5000);
      }
    } finally {
      abortControllersRef.current.delete(taskId);
    }
  };

  // Safe decrypted preview (images excluding SVG, and plain text / notes)
  const handlePreviewItem = async (item: VaultTransferItem) => {
    if (!token || !vaultKey) {
      showToast('Reconnect Google Drive to view files.', 'error');
      return null;
    }
    try {
      const encBuf = await downloadDriveFile(token, item.driveFileId);
      const { data, header } = await decryptFilePayload(vaultKey, encBuf);
      if (item.kind === 'note' || header.mimeType.startsWith('text/')) {
        return {
          item,
          kind: 'text' as const,
          textContent: new TextDecoder().decode(data),
        };
      }
      if (header.mimeType.startsWith('image/') && header.mimeType !== 'image/svg+xml') {
        const blobUrl = URL.createObjectURL(new Blob([data], { type: header.mimeType }));
        return {
          item,
          kind: 'image' as const,
          blobUrl,
        };
      }
      return { item, kind: 'binary' as const };
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast(err instanceof Error ? err.message : 'Could not decrypt preview.', 'error');
      }
      return null;
    }
  };

  const handleCopyNoteText = async (item: VaultTransferItem): Promise<boolean> => {
    if (!token || !vaultKey) return false;
    try {
      const encBuf = await downloadDriveFile(token, item.driveFileId);
      const { data } = await decryptFilePayload(vaultKey, encBuf);
      await navigator.clipboard.writeText(new TextDecoder().decode(data));
      showToast('Note copied to clipboard.');
      return true;
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast('Could not copy note.', 'error');
      }
      return false;
    }
  };

  // Rename current device in encrypted registry
  const handleRenameCurrentDevice = async (newName: string) => {
    if (!token || !folderId || !vaultKey) return;
    localDeviceRef.current = updateLocalDeviceName(newName);
    try {
      const { indexFileId: latestIdxId, payload } = await readLatestIndex(token, folderId, vaultKey);
      const nextDevices = payload.devices.map((d) =>
        d.deviceId === localDeviceRef.current.deviceId ? { ...d, name: newName } : d
      );
      await writeIndexPayload(
        token,
        folderId,
        vaultKey,
        { ...payload, devices: nextDevices },
        latestIdxId
      );
      showToast('Device name updated.');
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast('Could not update device name.', 'error');
      }
    }
  };

  // Lock vault on this device only (clears IndexedDB non-extractable key & cache)
  const handleLockVault = async () => {
    await clearPersistedVaultKey(vaultMeta?.vaultId);
    await clearVaultCache(user?.uid);
    setVaultKey(null);
    setVaultStage('unlock');
    setItems([]);
    setDevices([]);
    showToast('Vault locked on this device.');
  };

  // Execute confirmed destructive Google Drive operations
  const handleConfirmAction = async () => {
    if (!confirmState || !token || !folderId || !vaultKey) {
      setConfirmState(null);
      return;
    }

    setConfirmBusy(true);
    try {
      if (confirmState.kind === 'delete-items') {
        const idsToDelete = new Set(confirmState.items.map((i) => i.id));
        for (const item of confirmState.items) {
          await deleteDriveFile(token, item.driveFileId);
        }
        const { indexFileId: latestIdxId, payload } = await readLatestIndex(token, folderId, vaultKey);
        const remaining = payload.items.filter((i) => !idsToDelete.has(i.id));
        await writeIndexPayload(
          token,
          folderId,
          vaultKey,
          { ...payload, items: remaining },
          latestIdxId
        );
        showToast(
          `Deleted ${confirmState.items.length} encrypted item${confirmState.items.length === 1 ? '' : 's'} from Google Drive.`
        );
      } else if (confirmState.kind === 'remove-device') {
        const { indexFileId: latestIdxId, payload } = await readLatestIndex(token, folderId, vaultKey);
        const remainingDevices = payload.devices.filter(
          (d) => d.deviceId !== confirmState.device.deviceId
        );
        await writeIndexPayload(
          token,
          folderId,
          vaultKey,
          { ...payload, devices: remainingDevices },
          latestIdxId
        );
        showToast(`Removed ${confirmState.device.name}.`);
      } else if (confirmState.kind === 'wipe-vault') {
        const allFiles = await listVaultFiles(token, folderId);
        for (const f of allFiles) {
          await deleteDriveFile(token, f.id);
        }
        await deleteDriveFile(token, folderId);
        await clearPersistedVaultKey(vaultMeta?.vaultId);
        await clearVaultCache(user?.uid);
        setFolderId(null);
        setMetaFileId(null);
        setIndexFileId(null);
        setVaultMeta(null);
        setVaultKey(null);
        setItems([]);
        setDevices([]);
        setVaultStage('create');
        showToast('Vault and all encrypted files removed from Google Drive.');
      }
      setConfirmState(null);
    } catch (err) {
      if (!handleAuthError(err)) {
        showToast(err instanceof Error ? err.message : 'Action failed.', 'error');
      }
    } finally {
      setConfirmBusy(false);
    }
  };

  // Check for incoming Android Share Target items queued in IndexedDB
  const refreshPendingShares = useCallback(async () => {
    const queued = await peekSharedPayloads();
    const totalCount = queued.reduce(
      (sum, entry) => sum + entry.files.length + (entry.text || entry.url ? 1 : 0),
      0
    );
    setPendingShareCount(totalCount);
    return queued;
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('shared') === 'error') {
      showToast('Could not read shared item from Android. Please try again.', 'error');
      params.delete('shared');
      const next = params.toString();
      window.history.replaceState({}, '', `${window.location.pathname}${next ? `?${next}` : ''}`);
    }
    void refreshPendingShares();

    const handleResume = () => {
      if (document.visibilityState === 'visible') {
        void refreshPendingShares();
      }
    };
    document.addEventListener('visibilitychange', handleResume);
    window.addEventListener('pageshow', handleResume);
    return () => {
      document.removeEventListener('visibilitychange', handleResume);
      window.removeEventListener('pageshow', handleResume);
    };
  }, [refreshPendingShares, showToast]);

  // Drain queued Android shared files/notes immediately once unlocked and connected
  useEffect(() => {
    if (vaultStage !== 'ready' || !token || !folderId || !vaultKey) return;
    if (pendingShareCount === 0 && !window.location.search.includes('shared=1')) return;
    if (drainingSharesRef.current) return;

    const drain = async () => {
      drainingSharesRef.current = true;
      try {
        const queued = await peekSharedPayloads();
        if (queued.length === 0) {
          setPendingShareCount(0);
          return;
        }

        setSection('transfers');
        showToast('Encrypting and sending shared items from your device…');

        for (const entry of queued) {
          if (entry.files.length > 0) {
            const reconstructed = entry.files.map(
              (f) => new File([f.blob], f.name, { type: f.type || 'application/octet-stream' })
            );
            await handleUploadFiles(reconstructed);
          }

          const noteParts = [entry.text, entry.url].filter(Boolean);
          if (noteParts.length > 0) {
            const combined = noteParts.join('\n');
            await handleSendNote(entry.title || 'Shared note', combined);
          }

          await removeSharedPayload(entry.id);
        }

        setPendingShareCount(0);
        const params = new URLSearchParams(window.location.search);
        if (params.has('shared')) {
          params.delete('shared');
          const next = params.toString();
          window.history.replaceState({}, '', `${window.location.pathname}${next ? `?${next}` : ''}`);
        }
      } finally {
        drainingSharesRef.current = false;
      }
    };

    void drain();
  }, [vaultStage, token, folderId, vaultKey, pendingShareCount]);

  // Keep latest upload handler accessible to global drag-and-drop listeners
  handleUploadFilesRef.current = handleUploadFiles;

  // Full-window drag-and-drop handler so dropping files anywhere in VaultLink uploads immediately
  useEffect(() => {
    if (vaultStage !== 'ready') {
      windowDragDepthRef.current = 0;
      setIsWindowDragging(false);
      return;
    }

    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes('Files');

    const onDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      windowDragDepthRef.current += 1;
      setIsWindowDragging(true);
    };

    const onDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
    };

    const onDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      windowDragDepthRef.current = Math.max(0, windowDragDepthRef.current - 1);
      if (windowDragDepthRef.current === 0) {
        setIsWindowDragging(false);
      }
    };

    const onDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      windowDragDepthRef.current = 0;
      setIsWindowDragging(false);
      const dropped = e.dataTransfer?.files ? Array.from(e.dataTransfer.files) : [];
      if (dropped.length > 0 && handleUploadFilesRef.current) {
        setSection('transfers');
        void handleUploadFilesRef.current(dropped);
      }
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        windowDragDepthRef.current = 0;
        setIsWindowDragging(false);
      }
    };

    window.addEventListener('dragenter', onDragEnter);
    window.addEventListener('dragover', onDragOver);
    window.addEventListener('dragleave', onDragLeave);
    window.addEventListener('drop', onDrop);
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.removeEventListener('dragenter', onDragEnter);
      window.removeEventListener('dragover', onDragOver);
      window.removeEventListener('dragleave', onDragLeave);
      window.removeEventListener('drop', onDrop);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [vaultStage]);

  // ---------- Render Guards ----------

  if (isCheckingAuth) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F9] dark:bg-[#0D1117]">
        <div className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-400">
          <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
          <span>Checking VaultLink session…</span>
        </div>
      </div>
    );
  }

  if (needsAuth) {
    return (
      <>
        <SignedOutLanding
          onSignIn={() => void handleLogin()}
          isSigningIn={isLoggingIn}
          notice={authNotice}
          hasExistingSession={!!user}
          userEmail={previousUserEmail}
          onSignOutDifferentAccount={() => void handleLogout()}
          darkMode={darkMode}
          onToggleDark={() => setDarkMode((d) => !d)}
          pendingShareCount={pendingShareCount}
        />
        <OfflineIndicator />
      </>
    );
  }

  if (vaultStage === 'checking') {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#F6F7F9] dark:bg-[#0D1117]">
        <div className="flex items-center gap-3 text-sm text-slate-600 dark:text-slate-400">
          <RefreshCw className="h-4 w-4 animate-spin text-blue-600" />
          <span>Connecting to your encrypted Google Drive vault…</span>
        </div>
      </div>
    );
  }

  if (vaultStage === 'create' || vaultStage === 'unlock') {
    return (
      <>
        <VaultSetup
          mode={vaultStage}
          existingMeta={vaultMeta}
          userEmail={user?.email ?? null}
          onVaultReady={handleVaultReady}
          onSignOut={() => void handleLogout()}
        />
        <OfflineIndicator />
      </>
    );
  }

  // ---------- Authenticated Workspace ----------

  const navItems: Array<{ id: AppSection; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'transfers', label: 'Transfers', icon: ArrowLeftRight },
    { id: 'devices', label: 'Devices', icon: MonitorSmartphone },
    { id: 'security', label: 'Security', icon: ShieldCheck },
    { id: 'install', label: 'Install', icon: Download },
  ];

  const sectionTitles: Record<AppSection, string> = {
    transfers: 'Transfers',
    devices: 'Devices',
    security: 'Security & Sync',
    install: 'Install App',
  };

  const quotaPct =
    storageQuota?.limit && storageQuota.limit > 0
      ? Math.min(100, Math.round((storageQuota.usage / storageQuota.limit) * 100))
      : null;

  return (
    <div className="min-h-screen bg-[#F6F7F9] text-slate-900 dark:bg-[#0D1117] dark:text-[#E6EDF3]">
      {/* Desktop Left Sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col border-r border-[#E4E7EC] bg-white lg:flex dark:border-[#30363D] dark:bg-[#161B22]">
        <div className="flex h-16 items-center px-6">
          <span className="font-display text-lg font-bold tracking-tight text-slate-900 whitespace-nowrap dark:text-white">
            VaultLink
          </span>
        </div>

        <nav className="flex-1 space-y-1 px-3 py-2" aria-label="Primary navigation">
          {navItems.map((nav) => {
            const Icon = nav.icon;
            const active = section === nav.id;
            return (
              <button
                key={nav.id}
                type="button"
                onClick={() => setSection(nav.id)}
                className={`flex min-h-[42px] w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-blue-600/10 text-blue-700 dark:bg-blue-500/15 dark:text-blue-300'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-[#1f2630] dark:hover:text-slate-100'
                }`}
              >
                <Icon className="h-4 w-4 shrink-0" />
                {nav.label}
              </button>
            );
          })}
        </nav>

        <div className="space-y-4 border-t border-[#E4E7EC] p-4 dark:border-[#30363D]">
          {storageQuota && (
            <div>
              <div className="flex items-center justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Google Drive storage</span>
                <span className="font-mono tabular-nums">
                  {formatBytes(storageQuota.usage)}
                  {storageQuota.limit ? ` / ${formatBytes(storageQuota.limit)}` : ''}
                </span>
              </div>
              {quotaPct !== null && (
                <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                  <div className="h-full rounded-full bg-blue-600" style={{ width: `${Math.max(2, quotaPct)}%` }} />
                </div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2">
            <div className="min-w-0">
              <p className="truncate text-xs font-medium text-slate-900 dark:text-white">
                {user?.displayName || localDeviceRef.current.name}
              </p>
              <p className="truncate text-[11px] text-slate-500 dark:text-slate-400">
                {user?.email || 'Connected'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => void handleLogout()}
              aria-label="Sign out"
              title="Sign out"
              className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700 dark:hover:bg-slate-800 dark:hover:text-slate-200"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Layout Area */}
      <div className="flex min-h-screen flex-col lg:pl-64">
        {/* Compact Sticky Top Bar */}
        <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-4 border-b border-[#E4E7EC] bg-white/95 px-4 backdrop-blur-sm sm:px-6 lg:h-16 dark:border-[#30363D] dark:bg-[#161B22]/95">
          <div className="flex min-w-0 items-center gap-3">
            <span className="font-display text-base font-bold text-slate-900 lg:hidden whitespace-nowrap shrink-0 dark:text-white">
              VaultLink
            </span>
            <h1 className="hidden truncate font-display text-base font-semibold text-slate-900 lg:block dark:text-white">
              {sectionTitles[section]}
            </h1>
            <span className="hidden items-center gap-1 text-xs text-slate-500 xl:inline-flex dark:text-slate-400">
              <Lock className="h-3 w-3" />
              Encrypted
              {lastSyncedAt && (
                <>
                  <span aria-hidden="true" className="mx-1">·</span>
                  <span className="tabular-nums">
                    Synced {new Date(lastSyncedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  </span>
                </>
              )}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-2">
            <PWAInstallButton variant="compact" className="hidden sm:inline-flex" />
            <button
              type="button"
              onClick={() => (token ? void syncNow() : void handleLogin())}
              disabled={isSyncing || isLoggingIn}
              aria-label="Sync with Google Drive"
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-[#E4E7EC] bg-white px-3 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-50 disabled:opacity-60 whitespace-nowrap shrink-0 dark:border-[#30363D] dark:bg-[#0D1117] dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isSyncing || isLoggingIn ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">
                {isSyncing ? 'Syncing…' : token ? 'Sync' : 'Reconnect'}
              </span>
            </button>
            <button
              type="button"
              onClick={() => {
                setSection('transfers');
                window.setTimeout(() => fileInputRef.current?.click(), 50);
              }}
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-blue-700 whitespace-nowrap shrink-0"
            >
              <Upload className="h-3.5 w-3.5" />
              <span>Send</span>
            </button>
          </div>
        </header>

        {/* Inline Google Drive Re-auth Prompt (preserves local unlocked key & cached workspace) */}
        {needsReauthBanner && (
          <div className="border-b border-amber-200 bg-amber-50 px-4 py-3 sm:px-6 dark:border-amber-800/60 dark:bg-amber-950/50">
            <div className="flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
              <span>
                You’re still signed in and your vault is unlocked locally. Click <strong>Reconnect Drive</strong> to resume live Google Drive syncing.
              </span>
              <button
                type="button"
                onClick={() => void handleLogin()}
                disabled={isLoggingIn}
                className="rounded-md bg-amber-600 px-3 py-1.5 font-semibold text-white hover:bg-amber-700 disabled:opacity-60 whitespace-nowrap"
              >
                {isLoggingIn ? 'Reconnecting…' : 'Reconnect Drive'}
              </button>
            </div>
          </div>
        )}

        {/* Main Viewport */}
        <main className="mx-auto w-full max-w-6xl flex-1 px-4 pb-24 pt-6 sm:px-6 lg:pb-10">
          {section === 'transfers' && (
            <TransfersView
              items={items}
              activeTasks={activeTasks}
              isLoading={isLoadingIndex}
              onUploadFiles={(files) => void handleUploadFiles(files)}
              onSendNote={handleSendNote}
              onDownloadItem={(item) => void handleDownloadItem(item)}
              onPreviewItem={handlePreviewItem}
              onRequestDeleteItems={(targetItems) =>
                setConfirmState({ kind: 'delete-items', items: targetItems })
              }
              onCancelTask={handleCancelTask}
              onCopyNoteText={handleCopyNoteText}
              currentDeviceId={localDeviceRef.current.deviceId}
              fileInputRef={fileInputRef}
            />
          )}

          {section === 'devices' && vaultMeta && (
            <DevicesView
              devices={devices}
              currentDeviceId={localDeviceRef.current.deviceId}
              meta={vaultMeta}
              onRenameCurrentDevice={handleRenameCurrentDevice}
              onRequestRemoveDevice={(device) =>
                setConfirmState({ kind: 'remove-device', device })
              }
            />
          )}

          {section === 'security' && vaultMeta && (
            <SecurityView
              meta={vaultMeta}
              userEmail={user?.email ?? null}
              syncInterval={syncInterval}
              onChangeSyncInterval={handleChangeSyncInterval}
              darkMode={darkMode}
              onToggleDark={() => setDarkMode((d) => !d)}
              onLockVault={() => void handleLockVault()}
              onRequestWipeVault={() => setConfirmState({ kind: 'wipe-vault' })}
            />
          )}

          {section === 'install' && <InstallView />}
        </main>
      </div>

      {/* Mobile / Android Fixed Thumb-Zone Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="fixed bottom-0 left-0 right-0 z-30 grid grid-cols-4 border-t border-[#E4E7EC] bg-white/95 backdrop-blur-md pb-safe lg:hidden dark:border-[#30363D] dark:bg-[#161B22]/95"
      >
        {navItems.map((nav) => {
          const Icon = nav.icon;
          const active = section === nav.id;
          return (
            <button
              key={nav.id}
              type="button"
              onClick={() => setSection(nav.id)}
              className={`flex min-h-[54px] flex-col items-center justify-center gap-1 text-[10px] font-medium transition-colors ${
                active
                  ? 'text-blue-600 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400'
              }`}
            >
              <Icon className="h-5 w-5" />
              <span>{nav.label}</span>
            </button>
          );
        })}
      </nav>

      {/* Non-intrusive Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed bottom-20 left-1/2 z-50 -translate-x-1/2 rounded-lg border px-4 py-2.5 text-xs font-medium shadow-lg lg:bottom-6 ${
            toast.kind === 'error'
              ? 'border-red-200 bg-red-50 text-red-800 dark:border-red-800/70 dark:bg-red-950 dark:text-red-200'
              : 'border-[#E4E7EC] bg-slate-900 text-white dark:border-[#30363D] dark:bg-white dark:text-slate-900'
          }`}
        >
          {toast.message}
        </div>
      )}

      {/* Mandatory Confirmation Dialog for Destructive Google Drive Operations */}
      <ConfirmModal
        open={confirmState !== null}
        destructive
        busy={confirmBusy}
        title={
          confirmState?.kind === 'delete-items'
            ? confirmState.items.length === 1
              ? `Delete "${confirmState.items[0].name}"?`
              : `Delete ${confirmState.items.length} encrypted items?`
            : confirmState?.kind === 'remove-device'
              ? `Remove "${confirmState.device.name}"?`
              : 'Delete entire VaultLink vault?'
        }
        description={
          confirmState?.kind === 'delete-items'
            ? 'This permanently removes the encrypted file(s) from your Google Drive VaultLink folder and updates all paired devices. This action cannot be undone.'
            : confirmState?.kind === 'remove-device'
              ? 'This removes the device from your paired device list. If that device still knows your master passphrase, you should also create a new vault with a new passphrase.'
              : 'This permanently deletes every encrypted file, note, and metadata record inside your Google Drive VaultLink folder. This cannot be undone.'
        }
        items={
          confirmState?.kind === 'delete-items'
            ? confirmState.items.map((i) => i.name)
            : undefined
        }
        confirmLabel={
          confirmState?.kind === 'wipe-vault'
            ? 'Delete everything'
            : confirmState?.kind === 'remove-device'
              ? 'Remove device'
              : 'Delete permanently'
        }
        onConfirm={() => void handleConfirmAction()}
        onCancel={() => {
          if (!confirmBusy) setConfirmState(null);
        }}
      />

      {/* Full-Window Drag-and-Drop Upload Overlay */}
      {isWindowDragging && (
        <div
          role="region"
          aria-label="Drop files to upload"
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-slate-950/45 p-6 backdrop-blur-[2px]"
        >
          <div className="flex w-full max-w-lg flex-col items-center justify-center rounded-2xl border-2 border-dashed border-blue-500 bg-white px-8 py-14 text-center shadow-2xl dark:border-blue-400 dark:bg-[#161B22]">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600/10 text-blue-600 dark:bg-blue-500/15 dark:text-blue-400">
              <Upload className="h-7 w-7" />
            </div>
            <p className="font-display mt-4 text-lg font-bold text-slate-900 dark:text-white">
              Drop files to encrypt &amp; send
            </p>
            <p className="mt-1.5 text-sm text-slate-600 dark:text-slate-400">
              AES-256-GCM encrypted in your browser before uploading to Google Drive (max 150 MB per file).
            </p>
          </div>
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
}
