import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, EncryptedVaultPayload, PasswordEntry, VaultData } from '../types/mycloud';
import { decryptVault, encryptVault } from '../services/cryptoVault';
import {
  getFileModifiedTime,
  readJsonById,
  readJsonFile,
  writeJsonFile,
} from '../services/driveClient';

const AUTO_LOCK_MS = 5 * 60 * 1000; // 5 minutes
const VAULT_FILE_NAME = 'vault.enc';

const EMPTY_VAULT: VaultData = {
  version: 1,
  passwords: [],
  lockedMessages: [],
};

export function useSecurityVault(
  getValidToken: () => Promise<string>,
  rootFolderId: string | null,
) {
  const [hasVaultOnDrive, setHasVaultOnDrive] = useState(false);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [vaultData, setVaultData] = useState<VaultData>(EMPTY_VAULT);
  const [vaultLoading, setVaultLoading] = useState(false);
  const [vaultError, setVaultError] = useState<string | null>(null);

  const masterPasswordRef = useRef<string | null>(null);
  const vaultFileIdRef = useRef<string | null>(null);
  const vaultModifiedTimeRef = useRef<string | null>(null);
  const vaultPendingRef = useRef(0);
  const vaultDataRef = useRef<VaultData>(EMPTY_VAULT);
  const vaultPersistQueueRef = useRef<Promise<void>>(Promise.resolve());
  const encryptedCacheRef = useRef<EncryptedVaultPayload | null>(null);
  const autoLockTimerRef = useRef<number | null>(null);

  const lockVault = useCallback(() => {
    masterPasswordRef.current = null;
    setIsUnlocked(false);
    vaultDataRef.current = EMPTY_VAULT;
    setVaultData(EMPTY_VAULT);
    setVaultError(null);
    if (autoLockTimerRef.current) {
      window.clearTimeout(autoLockTimerRef.current);
      autoLockTimerRef.current = null;
    }
  }, []);

  const resetAutoLockTimer = useCallback(() => {
    if (!masterPasswordRef.current) return;
    if (autoLockTimerRef.current) {
      window.clearTimeout(autoLockTimerRef.current);
    }
    autoLockTimerRef.current = window.setTimeout(() => {
      lockVault();
    }, AUTO_LOCK_MS);
  }, [lockVault]);

  useEffect(() => {
    if (!isUnlocked) return;
    resetAutoLockTimer();
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'mousemove'];
    const onActivity = () => resetAutoLockTimer();
    for (const ev of events) {
      window.addEventListener(ev, onActivity, { passive: true });
    }
    return () => {
      for (const ev of events) {
        window.removeEventListener(ev, onActivity);
      }
      if (autoLockTimerRef.current) {
        window.clearTimeout(autoLockTimerRef.current);
      }
    };
  }, [isUnlocked, resetAutoLockTimer]);

  const checkVaultExists = useCallback(async () => {
    if (!rootFolderId) return;
    try {
      const token = await getValidToken();
      const res = await readJsonFile<EncryptedVaultPayload>(token, rootFolderId, VAULT_FILE_NAME);
      if (res) {
        vaultFileIdRef.current = res.fileId;
        vaultModifiedTimeRef.current = res.modifiedTime ?? null;
        encryptedCacheRef.current = res.data;
        setHasVaultOnDrive(true);
      } else {
        vaultFileIdRef.current = null;
        vaultModifiedTimeRef.current = null;
        encryptedCacheRef.current = null;
        setHasVaultOnDrive(false);
      }
    } catch {
      // Non-fatal check
    }
  }, [getValidToken, rootFolderId]);

  useEffect(() => {
    if (rootFolderId) {
      void checkVaultExists();
    } else {
      lockVault();
      setHasVaultOnDrive(false);
      vaultFileIdRef.current = null;
      encryptedCacheRef.current = null;
    }
  }, [rootFolderId, checkVaultExists, lockVault]);

  const mutateVault = useCallback(
    (updater: (current: VaultData) => VaultData, overrideMaster?: string): Promise<void> => {
      const pwCheck = overrideMaster ?? masterPasswordRef.current;
      if (!pwCheck || !rootFolderId) {
        return Promise.reject(new Error('Kho bảo mật đang khóa'));
      }
      const nextData = updater(vaultDataRef.current);
      if (!overrideMaster) {
        vaultDataRef.current = nextData;
        setVaultData(nextData);
      }

      vaultPendingRef.current += 1;
      const run = vaultPersistQueueRef.current
        .then(async () => {
          const pw = overrideMaster ?? masterPasswordRef.current;
          if (!pw || !rootFolderId) {
            throw new Error('Kho bảo mật đang khóa');
          }
          const token = await getValidToken();
          const encrypted = await encryptVault(vaultDataRef.current, pw);
          const saved = await writeJsonFile(
            token,
            rootFolderId,
            VAULT_FILE_NAME,
            vaultFileIdRef.current,
            encrypted,
          );
          vaultFileIdRef.current = saved.id;
          if (saved.modifiedTime) {
            vaultModifiedTimeRef.current = saved.modifiedTime;
          }
          encryptedCacheRef.current = encrypted;
          setHasVaultOnDrive(true);
          vaultDataRef.current = nextData;
          setVaultData(nextData);
        })
        .finally(() => {
          vaultPendingRef.current = Math.max(0, vaultPendingRef.current - 1);
        });
      vaultPersistQueueRef.current = run.catch(() => undefined);
      return run;
    },
    [getValidToken, rootFolderId],
  );

  const syncVaultFromDrive = useCallback(async () => {
    const pw = masterPasswordRef.current;
    if (!isUnlocked || !pw || !vaultFileIdRef.current || vaultPendingRef.current > 0) return;
    try {
      const token = await getValidToken();
      const remoteMtime = await getFileModifiedTime(token, vaultFileIdRef.current);
      if (!remoteMtime || remoteMtime === vaultModifiedTimeRef.current || vaultPendingRef.current > 0) {
        return;
      }
      const encrypted = await readJsonById<EncryptedVaultPayload>(token, vaultFileIdRef.current);
      const decrypted = await decryptVault(encrypted, pw);
      if (vaultPendingRef.current > 0) return;
      vaultModifiedTimeRef.current = remoteMtime;
      encryptedCacheRef.current = encrypted;
      vaultDataRef.current = decrypted;
      setVaultData(decrypted);
    } catch {
      // Non-fatal background sync
    }
  }, [getValidToken, isUnlocked]);

  useEffect(() => {
    if (!isUnlocked) return;
    const syncIfVisible = () => {
      if (document.visibilityState === 'visible') {
        void syncVaultFromDrive();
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
  }, [isUnlocked, syncVaultFromDrive]);

  const setupVault = useCallback(
    async (masterPassword: string) => {
      setVaultLoading(true);
      setVaultError(null);
      try {
        masterPasswordRef.current = masterPassword;
        await mutateVault(() => EMPTY_VAULT, masterPassword);
        setIsUnlocked(true);
      } catch (err) {
        masterPasswordRef.current = null;
        setVaultError(err instanceof Error ? err.message : 'Không thể tạo kho bảo mật');
        throw err;
      } finally {
        setVaultLoading(false);
      }
    },
    [mutateVault],
  );

  const unlockVault = useCallback(
    async (masterPassword: string) => {
      setVaultLoading(true);
      setVaultError(null);
      try {
        if (!encryptedCacheRef.current && rootFolderId) {
          const token = await getValidToken();
          const res = await readJsonFile<EncryptedVaultPayload>(token, rootFolderId, VAULT_FILE_NAME);
          if (res) {
            vaultFileIdRef.current = res.fileId;
            encryptedCacheRef.current = res.data;
          }
        }
        if (!encryptedCacheRef.current) {
          throw new Error('Chưa tìm thấy vault.enc trên Drive');
        }
        const decrypted = await decryptVault(encryptedCacheRef.current, masterPassword);
        masterPasswordRef.current = masterPassword;
        vaultDataRef.current = decrypted;
        setVaultData(decrypted);
        setIsUnlocked(true);
      } catch {
        masterPasswordRef.current = null;
        setVaultError('Master Password không đúng hoặc dữ liệu bị hỏng');
        throw new Error('WRONG_MASTER_PASSWORD');
      } finally {
        setVaultLoading(false);
      }
    },
    [getValidToken, rootFolderId],
  );

  const getMasterPassword = useCallback(() => masterPasswordRef.current, []);

  const addPassword = useCallback(
    async (entry: Omit<PasswordEntry, 'id' | 'updatedAt'>) => {
      const nextEntry: PasswordEntry = {
        ...entry,
        id: crypto.randomUUID(),
        updatedAt: new Date().toISOString(),
      };
      await mutateVault((cur) => ({
        ...cur,
        passwords: [nextEntry, ...cur.passwords],
      }));
    },
    [mutateVault],
  );

  const updatePassword = useCallback(
    async (id: string, patch: Partial<Omit<PasswordEntry, 'id'>>) => {
      await mutateVault((cur) => ({
        ...cur,
        passwords: cur.passwords.map((p) =>
          p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p,
        ),
      }));
    },
    [mutateVault],
  );

  const deletePassword = useCallback(
    async (id: string) => {
      await mutateVault((cur) => ({
        ...cur,
        passwords: cur.passwords.filter((p) => p.id !== id),
      }));
    },
    [mutateVault],
  );

  const importPasswords = useCallback(
    async (entries: Array<Omit<PasswordEntry, 'id' | 'updatedAt'>>): Promise<number> => {
      let addedCount = 0;
      await mutateVault((cur) => {
        const existingKeys = new Set(
          cur.passwords.map((p) => `${p.title}|${p.username}|${p.password}`),
        );
        const now = new Date().toISOString();
        const toAdd: PasswordEntry[] = [];
        for (const item of entries) {
          const key = `${item.title}|${item.username}|${item.password}`;
          if (existingKeys.has(key)) continue;
          existingKeys.add(key);
          toAdd.push({
            ...item,
            id: crypto.randomUUID(),
            updatedAt: now,
          });
        }
        addedCount = toAdd.length;
        if (toAdd.length === 0) return cur;
        return {
          ...cur,
          passwords: [...toAdd, ...cur.passwords],
        };
      });
      return addedCount;
    },
    [mutateVault],
  );

  const addLockedMessage = useCallback(
    async (msg: ChatMessage) => {
      await mutateVault((cur) => ({
        ...cur,
        lockedMessages: [...cur.lockedMessages, msg],
      }));
    },
    [mutateVault],
  );

  const updateLockedMessage = useCallback(
    async (id: string, updater: (msg: ChatMessage) => ChatMessage) => {
      await mutateVault((cur) => ({
        ...cur,
        lockedMessages: cur.lockedMessages.map((m) => (m.id === id ? updater(m) : m)),
      }));
    },
    [mutateVault],
  );

  const deleteLockedMessage = useCallback(
    async (id: string) => {
      await mutateVault((cur) => ({
        ...cur,
        lockedMessages: cur.lockedMessages.filter((m) => m.id !== id),
      }));
    },
    [mutateVault],
  );

  const deleteLockedMessages = useCallback(
    async (ids: string[]) => {
      if (ids.length === 0) return;
      const idSet = new Set(ids);
      await mutateVault((cur) => ({
        ...cur,
        lockedMessages: cur.lockedMessages.filter((m) => !idSet.has(m.id)),
      }));
    },
    [mutateVault],
  );

  return {
    hasVaultOnDrive,
    isUnlocked,
    vaultData,
    vaultLoading,
    vaultError,
    setupVault,
    unlockVault,
    lockVault,
    getMasterPassword,
    addPassword,
    updatePassword,
    deletePassword,
    importPasswords,
    addLockedMessage,
    updateLockedMessage,
    deleteLockedMessage,
    deleteLockedMessages,
  };
}
