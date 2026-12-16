import { useCallback, useEffect, useRef, useState } from 'react';
import type { ChatMessage, EncryptedVaultPayload, PasswordEntry, VaultData } from '../types/mycloud';
import { decryptVault, encryptVault } from '../services/cryptoVault';
import { readJsonFile, writeJsonFile } from '../services/driveClient';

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
  const encryptedCacheRef = useRef<EncryptedVaultPayload | null>(null);
  const autoLockTimerRef = useRef<number | null>(null);

  const lockVault = useCallback(() => {
    masterPasswordRef.current = null;
    setIsUnlocked(false);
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
        encryptedCacheRef.current = res.data;
        setHasVaultOnDrive(true);
      } else {
        vaultFileIdRef.current = null;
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

  const persistVault = useCallback(
    async (nextData: VaultData, overrideMaster?: string): Promise<void> => {
      const pw = overrideMaster ?? masterPasswordRef.current;
      if (!pw || !rootFolderId) {
        throw new Error('Kho bảo mật đang khóa');
      }
      const token = await getValidToken();
      const encrypted = await encryptVault(nextData, pw);
      const fileId = await writeJsonFile(
        token,
        rootFolderId,
        VAULT_FILE_NAME,
        vaultFileIdRef.current,
        encrypted,
      );
      vaultFileIdRef.current = fileId;
      encryptedCacheRef.current = encrypted;
      setHasVaultOnDrive(true);
      setVaultData(nextData);
    },
    [getValidToken, rootFolderId],
  );

  const setupVault = useCallback(
    async (masterPassword: string) => {
      setVaultLoading(true);
      setVaultError(null);
      try {
        masterPasswordRef.current = masterPassword;
        await persistVault(EMPTY_VAULT, masterPassword);
        setIsUnlocked(true);
      } catch (err) {
        masterPasswordRef.current = null;
        setVaultError(err instanceof Error ? err.message : 'Không thể tạo kho bảo mật');
        throw err;
      } finally {
        setVaultLoading(false);
      }
    },
    [persistVault],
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
      await persistVault({
        ...vaultData,
        passwords: [nextEntry, ...vaultData.passwords],
      });
    },
    [persistVault, vaultData],
  );

  const updatePassword = useCallback(
    async (id: string, patch: Partial<Omit<PasswordEntry, 'id'>>) => {
      await persistVault({
        ...vaultData,
        passwords: vaultData.passwords.map((p) =>
          p.id === id ? { ...p, ...patch, updatedAt: new Date().toISOString() } : p,
        ),
      });
    },
    [persistVault, vaultData],
  );

  const deletePassword = useCallback(
    async (id: string) => {
      await persistVault({
        ...vaultData,
        passwords: vaultData.passwords.filter((p) => p.id !== id),
      });
    },
    [persistVault, vaultData],
  );

  const addLockedMessage = useCallback(
    async (msg: ChatMessage) => {
      await persistVault({
        ...vaultData,
        lockedMessages: [...vaultData.lockedMessages, msg],
      });
    },
    [persistVault, vaultData],
  );

  const updateLockedMessage = useCallback(
    async (id: string, updater: (msg: ChatMessage) => ChatMessage) => {
      await persistVault({
        ...vaultData,
        lockedMessages: vaultData.lockedMessages.map((m) => (m.id === id ? updater(m) : m)),
      });
    },
    [persistVault, vaultData],
  );

  const deleteLockedMessage = useCallback(
    async (id: string) => {
      await persistVault({
        ...vaultData,
        lockedMessages: vaultData.lockedMessages.filter((m) => m.id !== id),
      });
    },
    [persistVault, vaultData],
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
    addLockedMessage,
    updateLockedMessage,
    deleteLockedMessage,
  };
}
