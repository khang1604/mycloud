import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  Channel,
  ChatMessage,
  DriveAppConfig,
  DriveIndex,
  UploadTask,
  UserProfile,
} from '../types/mycloud';
import type { SyncedUiPreferences } from '../services/uiTheme';
import {
  clearStoredAuth,
  clearStoredTokensOnly,
  fetchGoogleUserProfile,
  fetchServerSession,
  getRememberMe,
  getSavedClientId,
  getSavedLoginHint,
  loadStoredToken,
  logoutServerSession,
  requestGoogleToken,
  revokeGoogleToken,
  saveClientId,
  saveLoginHint,
  saveTokenStorage,
  startServerOAuthLogin,
} from '../services/googleAuth';
import {
  deleteDriveFile,
  ensureWorkspaceFolders,
  findFileInFolder,
  findLatestFileMeta,
  getStorageQuota,
  readJsonById,
  readJsonFile,
  setFilePublicAccess,
  writeJsonFile,
  type StorageQuota,
  type WorkspaceFolders,
} from '../services/driveClient';
import {
  startResumableUpload,
  type ResumableUploadController,
} from '../services/resumableUpload';
import { encryptBinaryFile } from '../services/cryptoVault';
import { extractHashtags } from '../services/markdownParser';

const INDEX_FILE_NAME = 'index.json';
const CONFIG_FILE_NAME = 'config.json';
const PROACTIVE_REFRESH_MS = 5 * 60 * 1000;
const DEFAULT_CHANNEL: Channel = {
  id: 'general',
  name: 'Chung',
  isLocked: false,
  createdAt: new Date().toISOString(),
};

const INITIAL_INDEX: DriveIndex = {
  version: 1,
  channels: [DEFAULT_CHANNEL],
  messages: [],
};

export function useMyCloud() {
  const [clientId, setClientId] = useState<string>(() => getSavedClientId());
  const [guestMode, setGuestMode] = useState(false);
  const [rememberMe, setRememberMe] = useState<boolean>(() => getRememberMe());
  const [savedEmail, setSavedEmail] = useState<string>(() => getSavedLoginHint());
  const [user, setUser] = useState<UserProfile | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);
  const [isAuthLoading, setIsAuthLoading] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);

  const [folders, setFolders] = useState<WorkspaceFolders | null>(null);
  const [quota, setQuota] = useState<StorageQuota>({
    limit: 0,
    usage: 0,
    usageInDrive: 0,
    usageInDriveTrash: 0,
  });
  const [indexData, setIndexData] = useState<DriveIndex>(INITIAL_INDEX);
  const [remoteUiPrefs, setRemoteUiPrefs] = useState<SyncedUiPreferences | null>(null);
  const [configLoaded, setConfigLoaded] = useState(false);
  const [activeView, setActiveView] = useState<string>('general'); // channelId or 'vault'
  const [uploadTasks, setUploadTasks] = useState<UploadTask[]>([]);

  const tokenRef = useRef<{ accessToken: string; expiresAt: number } | null>(null);
  const indexFileIdRef = useRef<string | null>(null);
  const indexModifiedTimeRef = useRef<string | null>(null);
  const pendingMutationsRef = useRef(0);
  const indexDataRef = useRef<DriveIndex>(INITIAL_INDEX);
  const persistQueueRef = useRef<Promise<void>>(Promise.resolve());
  const configFileIdRef = useRef<string | null>(null);
  const configModifiedTimeRef = useRef<string | null>(null);
  const configPendingRef = useRef(0);
  const configPersistQueueRef = useRef<Promise<void>>(Promise.resolve());
  const uploadControllersRef = useRef<Map<string, ResumableUploadController>>(new Map());
  const loginHintRef = useRef<string>(getSavedLoginHint());
  const bootRestoreRanRef = useRef(false);
  const tokenRefreshPromiseRef = useRef<Promise<string> | null>(null);
  const serverAuthEnabledRef = useRef(false);
  const usingServerSessionRef = useRef(false);

  const getBackgroundTokenAsync = useCallback(async (): Promise<string | null> => {
    const current = tokenRef.current;
    const canUseServerRefresh =
      usingServerSessionRef.current || (serverAuthEnabledRef.current && rememberMe && !guestMode);
    const validToken = current && Date.now() < current.expiresAt ? current.accessToken : null;
    const needsProactiveRefresh = Boolean(
      canUseServerRefresh && current && Date.now() >= current.expiresAt - PROACTIVE_REFRESH_MS,
    );

    if (validToken && !needsProactiveRefresh) {
      return validToken;
    }

    if (canUseServerRefresh) {
      if (tokenRefreshPromiseRef.current) {
        try {
          return await tokenRefreshPromiseRef.current;
        } catch {
          return validToken;
        }
      }
      const refreshPromise = (async (): Promise<string> => {
        const srv = await fetchServerSession();
        if (srv.authenticated && srv.accessToken && srv.expiresAt) {
          const refreshed = { accessToken: srv.accessToken, expiresAt: srv.expiresAt };
          tokenRef.current = refreshed;
          usingServerSessionRef.current = true;
          saveTokenStorage(refreshed, { guestMode: false, rememberMe: true });
          setSessionExpired(false);
          return refreshed.accessToken;
        }
        if (srv.transientError && validToken) {
          return validToken;
        }
        if (!srv.transientError) {
          setSessionExpired(true);
        }
        throw new Error(srv.transientError ? 'SERVER_SESSION_TRANSIENT' : 'SERVER_SESSION_EXPIRED');
      })();
      tokenRefreshPromiseRef.current = refreshPromise;
      try {
        return await refreshPromise;
      } catch {
        return validToken;
      } finally {
        tokenRefreshPromiseRef.current = null;
      }
    }

    setSessionExpired(true);
    return null;
  }, [guestMode, rememberMe]);

  const getValidToken = useCallback(async (): Promise<string> => {
    const current = tokenRef.current;
    if (current && Date.now() < current.expiresAt) {
      return current.accessToken;
    }
    if (tokenRefreshPromiseRef.current) {
      return tokenRefreshPromiseRef.current;
    }
    const refreshPromise = (async () => {
      try {
        if (
          usingServerSessionRef.current ||
          (serverAuthEnabledRef.current && rememberMe && !guestMode)
        ) {
          const srv = await fetchServerSession();
          if (srv.authenticated && srv.accessToken && srv.expiresAt) {
            const refreshed = { accessToken: srv.accessToken, expiresAt: srv.expiresAt };
            tokenRef.current = refreshed;
            usingServerSessionRef.current = true;
            saveTokenStorage(refreshed, { guestMode: false, rememberMe: true });
            setSessionExpired(false);
            return refreshed.accessToken;
          }
        }
        if (!clientId) {
          throw new Error('Thiếu Google Client ID');
        }
        const refreshed = await requestGoogleToken({
          clientId,
          prompt: '',
          loginHint: loginHintRef.current || undefined,
        });
        tokenRef.current = refreshed;
        saveTokenStorage(refreshed, { guestMode, rememberMe });
        setSessionExpired(false);
        return refreshed.accessToken;
      } finally {
        tokenRefreshPromiseRef.current = null;
      }
    })();
    tokenRefreshPromiseRef.current = refreshPromise;
    return refreshPromise;
  }, [clientId, guestMode, rememberMe]);

  const hydrateWorkspace = useCallback(async (accessToken: string) => {
    setConfigLoaded(false);
    const [profile, wsFolders, storageQuota] = await Promise.all([
      fetchGoogleUserProfile(accessToken),
      ensureWorkspaceFolders(accessToken),
      getStorageQuota(accessToken),
    ]);

    setUser(profile);
    loginHintRef.current = profile.email;
    setSavedEmail(profile.email);
    saveLoginHint(profile.email, guestMode);
    setFolders(wsFolders);
    setQuota(storageQuota);

    const [existing, existingConfig] = await Promise.all([
      readJsonFile<DriveIndex>(accessToken, wsFolders.rootId, INDEX_FILE_NAME),
      readJsonFile<DriveAppConfig>(accessToken, wsFolders.rootId, CONFIG_FILE_NAME),
    ]);

    if (existingConfig?.data?.uiPrefs) {
      configFileIdRef.current = existingConfig.fileId;
      configModifiedTimeRef.current = existingConfig.modifiedTime ?? null;
      setRemoteUiPrefs(existingConfig.data.uiPrefs);
    } else {
      configFileIdRef.current = existingConfig?.fileId ?? null;
      configModifiedTimeRef.current = existingConfig?.modifiedTime ?? null;
      setRemoteUiPrefs(null);
    }
    setConfigLoaded(true);

    if (existing) {
      indexFileIdRef.current = existing.fileId;
      indexModifiedTimeRef.current = existing.modifiedTime ?? null;
      const channels =
        existing.data.channels?.length > 0 ? existing.data.channels : [DEFAULT_CHANNEL];
      const nextIndex: DriveIndex = {
        version: existing.data.version ?? 1,
        channels,
        messages: Array.isArray(existing.data.messages) ? existing.data.messages : [],
      };
      indexDataRef.current = nextIndex;
      setIndexData(nextIndex);
      setActiveView(channels[0].id);
    } else {
      const created = await writeJsonFile(
        accessToken,
        wsFolders.rootId,
        INDEX_FILE_NAME,
        null,
        INITIAL_INDEX,
      );
      indexFileIdRef.current = created.id;
      indexModifiedTimeRef.current = created.modifiedTime ?? null;
      indexDataRef.current = INITIAL_INDEX;
      setIndexData(INITIAL_INDEX);
      setActiveView(DEFAULT_CHANNEL.id);
    }
  }, [guestMode]);

  // Restore session on page reload / browser restart (prefers HttpOnly server refresh cookie if enabled)
  useEffect(() => {
    if (user || bootRestoreRanRef.current) return;
    bootRestoreRanRef.current = true;

    const params = new URLSearchParams(window.location.search);
    const authErrCode = params.get('auth_error');
    if (authErrCode) {
      const msgMap: Record<string, string> = {
        oauth_failed: 'Đăng nhập Google thất bại hoặc bị hủy',
        no_refresh_token: 'Google chưa cấp quyền duy trì lâu dài, vui lòng thử lại',
        server_auth_disabled: 'Server OAuth chưa được cấu hình',
      };
      setAuthError(msgMap[authErrCode] ?? 'Đăng nhập Google thất bại');
      window.history.replaceState({}, '', window.location.pathname);
    }

    let cancelled = false;
    setIsAuthLoading(true);

    void (async () => {
      try {
        const srv = await fetchServerSession();
        if (cancelled) return;
        serverAuthEnabledRef.current = srv.serverAuthEnabled;

        if (srv.authenticated && srv.accessToken && srv.expiresAt) {
          const token = { accessToken: srv.accessToken, expiresAt: srv.expiresAt };
          usingServerSessionRef.current = true;
          tokenRef.current = token;
          setGuestMode(false);
          setRememberMe(true);
          setSessionExpired(false);
          saveTokenStorage(token, { guestMode: false, rememberMe: true });
          await hydrateWorkspace(token.accessToken);
          return;
        }

        const stored = loadStoredToken();
        if (stored && Date.now() < stored.expiresAt) {
          tokenRef.current = { accessToken: stored.accessToken, expiresAt: stored.expiresAt };
          if (stored.fromPersistent) {
            saveTokenStorage(tokenRef.current, { guestMode: false, rememberMe: true });
          }
          try {
            await hydrateWorkspace(stored.accessToken);
            return;
          } catch {
            tokenRef.current = null;
            clearStoredTokensOnly();
          }
        }

        if (clientId && getRememberMe() && loginHintRef.current) {
          try {
            const token = await requestGoogleToken({
              clientId,
              prompt: '',
              loginHint: loginHintRef.current,
            });
            if (cancelled) return;
            tokenRef.current = token;
            saveTokenStorage(token, { guestMode: false, rememberMe: true });
            await hydrateWorkspace(token.accessToken);
          } catch {
            // Silent refresh failed or blocked by browser; fall back to 1-click sign-in button
          }
        }
      } finally {
        if (!cancelled) {
          setIsAuthLoading(false);
        }
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [clientId, hydrateWorkspace, user]);

  const signIn = useCallback(
    async (
      customClientId?: string,
      isGuest?: boolean,
      forceSelectAccount?: boolean,
      keepSignedIn?: boolean,
    ) => {
      const effectiveClientId = (customClientId ?? clientId).trim();
      const effectiveGuest = isGuest ?? guestMode;
      const effectiveRemember = effectiveGuest ? false : (keepSignedIn ?? rememberMe);

      if (!effectiveGuest && effectiveRemember && serverAuthEnabledRef.current) {
        setAuthError(null);
        setIsAuthLoading(true);
        startServerOAuthLogin({ selectAccount: forceSelectAccount });
        return;
      }

      if (!effectiveClientId) {
        setAuthError('Vui lòng nhập Google OAuth Client ID');
        return;
      }

      setIsAuthLoading(true);
      setAuthError(null);
      try {
        setClientId(effectiveClientId);
        setGuestMode(effectiveGuest);
        setRememberMe(effectiveRemember);
        saveClientId(effectiveClientId, effectiveGuest);

        const token = await requestGoogleToken({
          clientId: effectiveClientId,
          prompt: forceSelectAccount ? 'select_account' : undefined,
          loginHint: forceSelectAccount || effectiveGuest ? undefined : loginHintRef.current || undefined,
        });
        usingServerSessionRef.current = false;
        tokenRef.current = token;
        setSessionExpired(false);
        saveTokenStorage(token, {
          guestMode: effectiveGuest,
          rememberMe: effectiveRemember,
        });
        await hydrateWorkspace(token.accessToken);
      } catch (err) {
        setAuthError(err instanceof Error ? err.message : 'Đăng nhập thất bại');
      } finally {
        setIsAuthLoading(false);
      }
    },
    [clientId, guestMode, hydrateWorkspace, rememberMe],
  );

  const switchAccount = useCallback(async () => {
    await signIn(clientId, guestMode, true, rememberMe);
  }, [clientId, guestMode, rememberMe, signIn]);

  const signOut = useCallback(() => {
    if (usingServerSessionRef.current || serverAuthEnabledRef.current) {
      void logoutServerSession();
    }
    if (tokenRef.current) {
      revokeGoogleToken(tokenRef.current.accessToken);
    }
    usingServerSessionRef.current = false;
    tokenRef.current = null;
    indexFileIdRef.current = null;
    configFileIdRef.current = null;
    configModifiedTimeRef.current = null;
    loginHintRef.current = '';
    bootRestoreRanRef.current = false;
    tokenRefreshPromiseRef.current = null;
    setSessionExpired(false);
    setConfigLoaded(false);
    setRemoteUiPrefs(null);
    setRememberMe(false);
    setSavedEmail('');
    clearStoredAuth();
    setUser(null);
    setFolders(null);
    indexDataRef.current = INITIAL_INDEX;
    setIndexData(INITIAL_INDEX);
    setActiveView('general');
    setUploadTasks([]);
  }, []);

  const mutateIndex = useCallback(
    (updater: (current: DriveIndex) => DriveIndex): Promise<void> => {
      const nextIndex = updater(indexDataRef.current);
      indexDataRef.current = nextIndex;
      setIndexData(nextIndex);
      pendingMutationsRef.current += 1;

      const run = persistQueueRef.current
        .then(async () => {
          if (!folders) return;
          const token = await getValidToken();
          if (!indexFileIdRef.current) {
            const existingId = await findFileInFolder(token, folders.rootId, INDEX_FILE_NAME);
            if (existingId) {
              indexFileIdRef.current = existingId;
            }
          }
          const saved = await writeJsonFile(
            token,
            folders.rootId,
            INDEX_FILE_NAME,
            indexFileIdRef.current,
            indexDataRef.current,
          );
          indexFileIdRef.current = saved.id;
          if (saved.modifiedTime) {
            indexModifiedTimeRef.current = saved.modifiedTime;
          }
        })
        .finally(() => {
          pendingMutationsRef.current = Math.max(0, pendingMutationsRef.current - 1);
        });
      persistQueueRef.current = run.catch(() => undefined);
      return run;
    },
    [folders, getValidToken],
  );

  const syncIndexFromDrive = useCallback(async (force = false) => {
    if (!folders || pendingMutationsRef.current > 0) return;
    try {
      const token = force ? await getValidToken() : await getBackgroundTokenAsync();
      if (!token) return;

      const latest = await findLatestFileMeta(token, folders.rootId, INDEX_FILE_NAME);
      if (!latest || pendingMutationsRef.current > 0) return;

      if (
        !force &&
        latest.id === indexFileIdRef.current &&
        latest.modifiedTime === indexModifiedTimeRef.current
      ) {
        return;
      }

      const remoteData = await readJsonById<DriveIndex>(token, latest.id);
      if (pendingMutationsRef.current > 0) return;
      const channels =
        remoteData.channels?.length > 0 ? remoteData.channels : [DEFAULT_CHANNEL];
      const nextIndex: DriveIndex = {
        version: remoteData.version ?? 1,
        channels,
        messages: Array.isArray(remoteData.messages) ? remoteData.messages : [],
      };
      indexFileIdRef.current = latest.id;
      indexModifiedTimeRef.current = latest.modifiedTime ?? null;
      indexDataRef.current = nextIndex;
      setIndexData(nextIndex);
    } catch (err) {
      if (err instanceof Error && err.message === 'TOKEN_EXPIRED') {
        tokenRef.current = null;
        clearStoredTokensOnly();
        void getBackgroundTokenAsync();
      }
    }
  }, [folders, getBackgroundTokenAsync, getValidToken]);

  const syncConfigFromDrive = useCallback(async (force = false) => {
    if (!folders || configPendingRef.current > 0) return;
    try {
      const token = force ? await getValidToken() : await getBackgroundTokenAsync();
      if (!token) return;

      const latest = await findLatestFileMeta(token, folders.rootId, CONFIG_FILE_NAME);
      if (!latest || configPendingRef.current > 0) return;

      if (
        !force &&
        latest.id === configFileIdRef.current &&
        latest.modifiedTime === configModifiedTimeRef.current
      ) {
        return;
      }

      const remoteCfg = await readJsonById<DriveAppConfig>(token, latest.id);
      if (configPendingRef.current > 0) return;
      configFileIdRef.current = latest.id;
      configModifiedTimeRef.current = latest.modifiedTime ?? null;
      if (remoteCfg?.uiPrefs) {
        setRemoteUiPrefs({ ...remoteCfg.uiPrefs });
      }
    } catch (err) {
      if (err instanceof Error && err.message === 'TOKEN_EXPIRED') {
        tokenRef.current = null;
        clearStoredTokensOnly();
        void getBackgroundTokenAsync();
      }
    }
  }, [folders, getBackgroundTokenAsync, getValidToken]);

  const reconnectSession = useCallback(async () => {
    await getValidToken();
    setSessionExpired(false);
    await Promise.all([syncIndexFromDrive(true), syncConfigFromDrive(true)]);
  }, [getValidToken, syncIndexFromDrive, syncConfigFromDrive]);

  const saveAppConfig = useCallback(
    (uiPrefs: SyncedUiPreferences): Promise<void> => {
      configPendingRef.current += 1;
      const run = configPersistQueueRef.current
        .then(async () => {
          if (!folders) return;
          const token = await getValidToken();
          if (!configFileIdRef.current) {
            const existingId = await findFileInFolder(token, folders.rootId, CONFIG_FILE_NAME);
            if (existingId) {
              configFileIdRef.current = existingId;
            }
          }
          const payload: DriveAppConfig = { version: 1, uiPrefs };
          const saved = await writeJsonFile(
            token,
            folders.rootId,
            CONFIG_FILE_NAME,
            configFileIdRef.current,
            payload,
          );
          configFileIdRef.current = saved.id;
          if (saved.modifiedTime) {
            configModifiedTimeRef.current = saved.modifiedTime;
          }
        })
        .finally(() => {
          configPendingRef.current = Math.max(0, configPendingRef.current - 1);
        });
      configPersistQueueRef.current = run.catch(() => undefined);
      return run;
    },
    [folders, getValidToken],
  );

  const uploadCustomWallpaper = useCallback(
    async (blob: Blob, previousFileId?: string): Promise<string> => {
      if (!folders) throw new Error('Drive chưa sẵn sàng');
      const token = await getValidToken();
      const controller = startResumableUpload({
        file: blob,
        fileName: `wallpaper-${Date.now()}.jpg`,
        mimeType: blob.type || 'image/jpeg',
        folderId: folders.filesId,
        accessToken: token,
      });
      const res = await controller.promise;
      if (previousFileId && previousFileId !== res.id) {
        void deleteDriveFile(token, previousFileId).catch(() => undefined);
      }
      return res.id;
    },
    [folders, getValidToken],
  );

  useEffect(() => {
    if (!user || !folders) return;
    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncIndexFromDrive();
        void syncConfigFromDrive();
      }
    };
    const timer = window.setInterval(syncIfVisible, 5000);
    window.addEventListener('focus', syncIfVisible);
    document.addEventListener('visibilitychange', syncIfVisible);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', syncIfVisible);
      document.removeEventListener('visibilitychange', syncIfVisible);
    };
  }, [user, folders, syncIndexFromDrive, syncConfigFromDrive]);

  const createChannel = useCallback(
    async (name: string, isLocked: boolean) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const newChannel: Channel = {
        id: crypto.randomUUID(),
        name: trimmed,
        isLocked,
        createdAt: new Date().toISOString(),
      };
      await mutateIndex((cur) => ({
        ...cur,
        channels: [...cur.channels, newChannel],
      }));
      setActiveView(newChannel.id);
    },
    [mutateIndex],
  );

  const sendPublicMessage = useCallback(
    async (msg: ChatMessage) => {
      await mutateIndex((cur) => ({
        ...cur,
        messages: [...cur.messages, msg],
      }));
    },
    [mutateIndex],
  );

  const togglePinPublicMessage = useCallback(
    async (id: string) => {
      await mutateIndex((cur) => ({
        ...cur,
        messages: cur.messages.map((m) =>
          m.id === id ? { ...m, isPinned: !m.isPinned } : m,
        ),
      }));
    },
    [mutateIndex],
  );

  const deletePublicMessage = useCallback(
    async (msg: ChatMessage) => {
      if (msg.attachment?.driveFileId) {
        const token = await getValidToken();
        await deleteDriveFile(token, msg.attachment.driveFileId);
      }
      await mutateIndex((cur) => ({
        ...cur,
        messages: cur.messages.filter((m) => m.id !== msg.id),
      }));
    },
    [getValidToken, mutateIndex],
  );

  const deletePublicMessages = useCallback(
    async (msgs: ChatMessage[]) => {
      if (msgs.length === 0) return;
      const needsToken = msgs.some((m) => Boolean(m.attachment?.driveFileId));
      const token = needsToken ? await getValidToken() : '';
      const deletedIds = new Set<string>();

      try {
        for (const msg of msgs) {
          if (msg.attachment?.driveFileId) {
            await deleteDriveFile(token, msg.attachment.driveFileId);
          }
          deletedIds.add(msg.id);
        }
      } finally {
        if (deletedIds.size > 0) {
          await mutateIndex((cur) => ({
            ...cur,
            messages: cur.messages.filter((m) => !deletedIds.has(m.id)),
          }));
        }
      }
    },
    [getValidToken, mutateIndex],
  );

  const togglePublicShare = useCallback(
    async (
      msg: ChatMessage,
      onLockedUpdate?: (id: string, updater: (m: ChatMessage) => ChatMessage) => Promise<void>,
    ) => {
      if (!msg.attachment) return;
      const token = await getValidToken();
      const nextPublic = !msg.attachment.isPublic;
      const res = await setFilePublicAccess(token, msg.attachment.driveFileId, nextPublic);

      if (onLockedUpdate) {
        await onLockedUpdate(msg.id, (m) =>
          m.attachment
            ? {
                ...m,
                attachment: {
                  ...m.attachment,
                  isPublic: res.isPublic,
                  webViewLink: res.webViewLink,
                  webContentLink: res.webContentLink,
                },
              }
            : m,
        );
      } else {
        await mutateIndex((cur) => ({
          ...cur,
          messages: cur.messages.map((m) =>
            m.id === msg.id && m.attachment
              ? {
                  ...m,
                  attachment: {
                    ...m.attachment,
                    isPublic: res.isPublic,
                    webViewLink: res.webViewLink,
                    webContentLink: res.webContentLink,
                  },
                }
              : m,
          ),
        }));
      }
    },
    [getValidToken, mutateIndex],
  );

  const enqueueFileUpload = useCallback(
    async (params: {
      file: File;
      channelId: string;
      caption?: string;
      encryptFile?: boolean;
      masterPassword?: string | null;
      onCompleteLocked?: (msg: ChatMessage) => Promise<void>;
    }) => {
      if (!folders) return;
      const taskId = crypto.randomUUID();
      const shouldEncrypt = Boolean(params.encryptFile && params.masterPassword);

      const newTask: UploadTask = {
        id: taskId,
        channelId: params.channelId,
        fileName: params.file.name,
        fileSize: params.file.size,
        mimeType: params.file.type || 'application/octet-stream',
        bytesUploaded: 0,
        speedBps: 0,
        status: 'uploading',
        encryptFile: shouldEncrypt,
        caption: params.caption,
      };

      setUploadTasks((prev) => [...prev, newTask]);

      try {
        const token = await getValidToken();
        const blobToUpload: Blob =
          shouldEncrypt && params.masterPassword
            ? await encryptBinaryFile(params.file, params.masterPassword)
            : params.file;
        const uploadName = shouldEncrypt ? `${params.file.name}.mcenc` : params.file.name;

        const controller = startResumableUpload({
          file: blobToUpload,
          fileName: uploadName,
          mimeType: shouldEncrypt ? 'application/octet-stream' : newTask.mimeType,
          folderId: folders.filesId,
          accessToken: token,
          onProgress: (bytesUploaded, speedBps) => {
            setUploadTasks((prev) =>
              prev.map((t) =>
                t.id === taskId ? { ...t, bytesUploaded, speedBps, status: 'uploading' } : t,
              ),
            );
          },
          onStatusChange: (status) => {
            setUploadTasks((prev) =>
              prev.map((t) => (t.id === taskId ? { ...t, status } : t)),
            );
          },
        });

        uploadControllersRef.current.set(taskId, controller);
        const result = await controller.promise;

        const message: ChatMessage = {
          id: crypto.randomUUID(),
          channelId: params.channelId,
          text: params.caption?.trim() || '',
          createdAt: new Date().toISOString(),
          tags: params.caption ? extractHashtags(params.caption) : [],
          attachment: {
            driveFileId: result.id,
            name: params.file.name,
            mimeType: newTask.mimeType,
            size: params.file.size,
            isEncrypted: shouldEncrypt,
            isPublic: false,
            webViewLink: result.webViewLink,
            webContentLink: result.webContentLink,
          },
        };

        if (params.onCompleteLocked) {
          await params.onCompleteLocked(message);
        } else {
          await sendPublicMessage(message);
        }

        setUploadTasks((prev) => prev.filter((t) => t.id !== taskId));
        void getStorageQuota(token).then(setQuota);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Upload thất bại';
        if (msg === 'UPLOAD_CANCELLED') {
          setUploadTasks((prev) => prev.filter((t) => t.id !== taskId));
        } else {
          setUploadTasks((prev) =>
            prev.map((t) => (t.id === taskId ? { ...t, status: 'error', error: msg } : t)),
          );
        }
      } finally {
        uploadControllersRef.current.delete(taskId);
      }
    },
    [folders, getValidToken, sendPublicMessage],
  );

  const pauseUpload = useCallback((taskId: string) => {
    uploadControllersRef.current.get(taskId)?.pause();
  }, []);

  const resumeUpload = useCallback((taskId: string) => {
    uploadControllersRef.current.get(taskId)?.resume();
  }, []);

  const cancelUpload = useCallback((taskId: string) => {
    uploadControllersRef.current.get(taskId)?.cancel();
  }, []);

  const refreshQuota = useCallback(async () => {
    try {
      const token = await getValidToken();
      const latest = await getStorageQuota(token);
      setQuota(latest);
    } catch {
      // Non-fatal
    }
  }, [getValidToken]);

  return {
    clientId,
    guestMode,
    rememberMe,
    savedEmail,
    user,
    sessionExpired,
    isAuthLoading,
    authError,
    folders,
    quota,
    indexData,
    remoteUiPrefs,
    configLoaded,
    activeView,
    setActiveView,
    uploadTasks,
    getValidToken,
    signIn,
    switchAccount,
    signOut,
    createChannel,
    sendPublicMessage,
    togglePinPublicMessage,
    deletePublicMessage,
    deletePublicMessages,
    togglePublicShare,
    enqueueFileUpload,
    saveAppConfig,
    syncConfigFromDrive,
    reconnectSession,
    uploadCustomWallpaper,
    pauseUpload,
    resumeUpload,
    cancelUpload,
    refreshQuota,
  };
}
