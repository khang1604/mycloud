import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { AttachmentMeta, ChatMessage } from './types/mycloud';
import { useMyCloud } from './hooks/useMyCloud';
import { useSecurityVault } from './hooks/useSecurityVault';
import { extractHashtags } from './services/markdownParser';
import { computeStorageBreakdown } from './services/storageStats';
import { deleteDriveFile, fetchDriveBlob } from './services/driveClient';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { ChatStream } from './components/ChatStream';
import { PasswordVaultView } from './components/PasswordVaultView';
import { StorageLibraryView } from './components/StorageLibraryView';
import { FilePreviewModal } from './components/FilePreviewModal';
import { ThemeCustomizerModal } from './components/ThemeCustomizerModal';
import {
  applyUiPrefs,
  blobToDataUrl,
  clearLegacyUiPrefs,
  DEFAULT_UI_PREFS,
  loadUiPrefs,
  sanitizeUiPrefs,
  saveUiPrefs,
  THEME_PRESETS,
  toSyncedUiPrefs,
  type SyncedUiPreferences,
  type UiPreferences,
} from './services/uiTheme';

export function App() {
  const cloud = useMyCloud();
  const vault = useSecurityVault(cloud.getValidToken, cloud.folders?.rootId ?? null);

  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(DEFAULT_UI_PREFS);
  const [syncStatus, setSyncStatus] = useState<string>('Tự động đồng bộ đa thiết bị qua Drive');
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<AttachmentMeta | null>(null);

  const uiPrefsRef = useRef<UiPreferences>(uiPrefs);
  uiPrefsRef.current = uiPrefs;
  const uiSyncTimerRef = useRef<number | null>(null);
  const wallpaperUploadingRef = useRef(false);
  const activeEmail = cloud.user?.email;

  useEffect(() => {
    clearLegacyUiPrefs();
  }, []);

  useEffect(() => {
    if (uiSyncTimerRef.current) {
      window.clearTimeout(uiSyncTimerRef.current);
      uiSyncTimerRef.current = null;
    }
    if (!activeEmail) {
      setUiPrefs(DEFAULT_UI_PREFS);
      return;
    }
    setUiPrefs(loadUiPrefs(activeEmail));
  }, [activeEmail]);

  useEffect(() => {
    applyUiPrefs(uiPrefs);
    if (activeEmail && !cloud.guestMode) {
      saveUiPrefs(uiPrefs, activeEmail);
    }
  }, [uiPrefs, activeEmail, cloud.guestMode]);

  useEffect(() => {
    return () => {
      if (uiSyncTimerRef.current) {
        window.clearTimeout(uiSyncTimerRef.current);
      }
    };
  }, []);

  const scheduleDriveUiSync = useCallback(
    (synced: SyncedUiPreferences) => {
      if (uiSyncTimerRef.current) {
        window.clearTimeout(uiSyncTimerRef.current);
      }
      setSyncStatus('Đang đồng bộ lên Drive...');
      uiSyncTimerRef.current = window.setTimeout(() => {
        void cloud
          .saveAppConfig(synced)
          .then(() => {
            setSyncStatus('Đã đồng bộ lên Drive');
          })
          .catch((err) => {
            setSyncStatus(
              err instanceof Error ? `Lỗi đồng bộ: ${err.message}` : 'Lỗi đồng bộ lên Drive',
            );
          });
      }, 400);
    },
    [cloud],
  );

  const handleUiPrefsChange = useCallback(
    (next: UiPreferences, wallpaperBlob?: Blob) => {
      const prevFileId = uiPrefsRef.current.customWallpaperFileId;
      setUiPrefs(next);

      if (!cloud.user || !cloud.folders) return;

      if (wallpaperBlob) {
        if (uiSyncTimerRef.current) {
          window.clearTimeout(uiSyncTimerRef.current);
        }
        wallpaperUploadingRef.current = true;
        setSyncStatus('Đang tải ảnh nền lên Drive...');
        void cloud
          .uploadCustomWallpaper(wallpaperBlob, prevFileId)
          .then(async (newFileId) => {
            const merged: UiPreferences = {
              ...uiPrefsRef.current,
              wallpaper: 'custom',
              customWallpaperFileId: newFileId,
            };
            setUiPrefs(merged);
            await cloud.saveAppConfig(toSyncedUiPrefs(merged));
            setSyncStatus('Đã đồng bộ ảnh nền lên Drive');
          })
          .catch((err) => {
            setSyncStatus(
              err instanceof Error ? `Lỗi đồng bộ ảnh nền: ${err.message}` : 'Lỗi đồng bộ ảnh nền',
            );
          })
          .finally(() => {
            wallpaperUploadingRef.current = false;
          });
        return;
      }

      if (wallpaperUploadingRef.current) {
        return;
      }

      if (prevFileId && !next.customWallpaperFileId) {
        void cloud
          .getValidToken()
          .then((token) => deleteDriveFile(token, prevFileId))
          .catch(() => undefined);
      }

      scheduleDriveUiSync(toSyncedUiPrefs(next));
    },
    [cloud, scheduleDriveUiSync],
  );

  // Sync remote config.json & custom wallpaper image across devices (isolated per account)
  useEffect(() => {
    if (!activeEmail || !cloud.configLoaded) return;
    if (!cloud.remoteUiPrefs) {
      setUiPrefs(DEFAULT_UI_PREFS);
      return;
    }
    const remote = sanitizeUiPrefs(cloud.remoteUiPrefs);
    const cur = uiPrefsRef.current;

    const syncedChanged =
      remote.preset !== cur.preset ||
      remote.accent !== cur.accent ||
      remote.fontScale !== cur.fontScale ||
      remote.wallpaper !== cur.wallpaper ||
      remote.wallpaperDim !== cur.wallpaperDim ||
      remote.customWallpaperFileId !== cur.customWallpaperFileId;

    const needsWallpaperFetch =
      Boolean(remote.customWallpaperFileId) &&
      (remote.customWallpaperFileId !== cur.customWallpaperFileId || !cur.customWallpaper);

    if (syncedChanged) {
      setUiPrefs((prev) => ({
        ...prev,
        ...toSyncedUiPrefs(remote),
        customWallpaper: remote.customWallpaperFileId
          ? remote.customWallpaperFileId === prev.customWallpaperFileId
            ? prev.customWallpaper
            : undefined
          : undefined,
      }));
    }

    if (!needsWallpaperFetch || !remote.customWallpaperFileId) return;
    const targetFileId = remote.customWallpaperFileId;
    let active = true;

    void (async () => {
      try {
        setSyncStatus('Đang tải ảnh nền từ Drive...');
        const token = await cloud.getValidToken();
        const rawBlob = await fetchDriveBlob(token, targetFileId);
        const imageBlob = rawBlob.type.startsWith('image/')
          ? rawBlob
          : new Blob([rawBlob], { type: 'image/jpeg' });
        const dataUrl = await blobToDataUrl(imageBlob);
        if (!active) return;
        setUiPrefs((prev) =>
          prev.customWallpaperFileId === targetFileId
            ? { ...prev, customWallpaper: dataUrl }
            : prev,
        );
        setSyncStatus('Đã đồng bộ từ Drive');
      } catch (err) {
        if (active) {
          setSyncStatus(
            err instanceof Error ? `Lỗi tải ảnh nền: ${err.message}` : 'Lỗi tải ảnh nền từ Drive',
          );
        }
      }
    })();

    return () => {
      active = false;
    };
  }, [cloud.remoteUiPrefs, cloud.configLoaded, activeEmail, cloud.getValidToken]);

  const activePreset = THEME_PRESETS.find((p) => p.id === uiPrefs.preset) ?? THEME_PRESETS[0];
  const isDark = activePreset.isDark;

  const lastChannelIdRef = useRef<string>('general');

  useEffect(() => {
    if (cloud.indexData.channels.some((c) => c.id === cloud.activeView)) {
      lastChannelIdRef.current = cloud.activeView;
    }
  }, [cloud.activeView, cloud.indexData.channels]);

  const allLibraryMessages = useMemo(
    () =>
      vault.isUnlocked
        ? [...cloud.indexData.messages, ...vault.vaultData.lockedMessages]
        : cloud.indexData.messages,
    [cloud.indexData.messages, vault.isUnlocked, vault.vaultData.lockedMessages],
  );

  const storageBreakdown = useMemo(
    () => computeStorageBreakdown(allLibraryMessages),
    [allLibraryMessages],
  );

  if (!cloud.user) {
    return (
      <AuthScreen
        initialClientId={cloud.clientId}
        savedEmail={cloud.savedEmail}
        isLoading={cloud.isAuthLoading}
        error={cloud.authError}
        onSignIn={async (cid, guest, remember) => {
          await cloud.signIn(cid, guest, false, remember);
        }}
      />
    );
  }

  const activeChannel =
    cloud.indexData.channels.find((c) => c.id === cloud.activeView) ??
    cloud.indexData.channels[0];

  const handleSendMessage = async (text: string) => {
    const msg: ChatMessage = {
      id: crypto.randomUUID(),
      channelId: activeChannel.id,
      text,
      createdAt: new Date().toISOString(),
      tags: extractHashtags(text),
    };
    if (activeChannel.isLocked) {
      await vault.addLockedMessage(msg);
    } else {
      await cloud.sendPublicMessage(msg);
    }
  };

  const handleUploadFile = async (file: File, caption: string, encryptFile: boolean) => {
    await cloud.enqueueFileUpload({
      file,
      channelId: activeChannel.id,
      caption,
      encryptFile: activeChannel.isLocked && encryptFile,
      masterPassword: vault.getMasterPassword(),
      onCompleteLocked: activeChannel.isLocked ? vault.addLockedMessage : undefined,
    });
  };

  const handleTogglePin = async (id: string) => {
    if (activeChannel.isLocked) {
      await vault.updateLockedMessage(id, (m) => ({ ...m, isPinned: !m.isPinned }));
    } else {
      await cloud.togglePinPublicMessage(id);
    }
  };

  const handleDeleteMessage = async (msg: ChatMessage) => {
    if (activeChannel.isLocked) {
      if (msg.attachment?.driveFileId) {
        const token = await cloud.getValidToken();
        await deleteDriveFile(token, msg.attachment.driveFileId);
      }
      await vault.deleteLockedMessage(msg.id);
    } else {
      await cloud.deletePublicMessage(msg);
    }
  };

  const handleDeleteMessages = async (msgs: ChatMessage[]) => {
    if (msgs.length === 0) return;
    const lockedChannelIds = new Set(
      cloud.indexData.channels.filter((c) => c.isLocked).map((c) => c.id),
    );
    const publicMsgs = msgs.filter((m) => !lockedChannelIds.has(m.channelId));
    const lockedMsgs = msgs.filter((m) => lockedChannelIds.has(m.channelId));

    if (publicMsgs.length > 0) {
      await cloud.deletePublicMessages(publicMsgs);
    }

    if (lockedMsgs.length > 0) {
      const needsToken = lockedMsgs.some((m) => Boolean(m.attachment?.driveFileId));
      const token = needsToken ? await cloud.getValidToken() : '';
      const deletedLockedIds: string[] = [];
      try {
        for (const msg of lockedMsgs) {
          if (msg.attachment?.driveFileId) {
            await deleteDriveFile(token, msg.attachment.driveFileId);
          }
          deletedLockedIds.push(msg.id);
        }
      } finally {
        if (deletedLockedIds.length > 0) {
          await vault.deleteLockedMessages(deletedLockedIds);
        }
      }
    }

    void cloud.refreshQuota();
  };

  const handleToggleShare = async (msg: ChatMessage) => {
    await cloud.togglePublicShare(
      msg,
      activeChannel.isLocked ? vault.updateLockedMessage : undefined,
    );
  };

  const channelMessages = activeChannel.isLocked
    ? vault.vaultData.lockedMessages
    : cloud.indexData.messages;

  return (
    <div className="h-full flex overflow-hidden bg-[var(--mc-bg)] text-[var(--mc-text)]">
      <Sidebar
        channels={cloud.indexData.channels}
        activeView={cloud.activeView}
        user={cloud.user}
        quota={cloud.quota}
        isDark={isDark}
        isVaultUnlocked={vault.isUnlocked}
        isOpenMobile={mobileMenuOpen}
        onCloseMobile={() => setMobileMenuOpen(false)}
        onSelectView={cloud.setActiveView}
        onCreateChannel={cloud.createChannel}
        onToggleTheme={() =>
          handleUiPrefsChange({
            ...uiPrefs,
            preset: isDark ? 'clean-light' : 'telegram-dark',
          })
        }
        onOpenThemeCustomizer={() => setThemeModalOpen(true)}
        onLockVault={vault.lockVault}
        onSwitchAccount={cloud.switchAccount}
        onRefreshQuota={cloud.refreshQuota}
        myCloudBytes={storageBreakdown.totalBytes}
        onOpenStorage={() => cloud.setActiveView('storage')}
        onSignOut={() => {
          vault.lockVault();
          cloud.signOut();
        }}
      />

      <div className="flex-1 flex flex-col min-w-0 h-full">
        {cloud.sessionExpired && (
          <div className="px-3 py-1.5 bg-amber-500/15 border-b border-amber-500/30 flex items-center justify-between gap-2 text-xs shrink-0">
            <span className="text-amber-300 font-medium">Phiên Google đã hết hạn</span>
            <button
              type="button"
              onClick={() => void cloud.reconnectSession()}
              className="px-2.5 py-1 rounded-md bg-[var(--mc-accent)] hover:bg-[var(--mc-accent-hover)] text-white font-medium transition-colors"
            >
              Kết nối lại
            </button>
          </div>
        )}

        <div className="flex-1 min-h-0 flex">
          {cloud.activeView === 'vault' ? (
            <PasswordVaultView
              passwords={vault.vaultData.passwords}
              hasVaultOnDrive={vault.hasVaultOnDrive}
              isUnlocked={vault.isUnlocked}
              loading={vault.vaultLoading}
              error={vault.vaultError}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              onSetup={vault.setupVault}
              onUnlock={vault.unlockVault}
              onLock={vault.lockVault}
              onAdd={vault.addPassword}
              onUpdate={vault.updatePassword}
              onDelete={vault.deletePassword}
              onImportCsv={vault.importPasswords}
            />
          ) : cloud.activeView === 'storage' ? (
            <StorageLibraryView
              messages={allLibraryMessages}
              channels={cloud.indexData.channels}
              breakdown={storageBreakdown}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              onBackToChat={() => cloud.setActiveView(lastChannelIdRef.current)}
              onPreviewAttachment={setPreviewAttachment}
              onDeleteMessages={handleDeleteMessages}
            />
          ) : (
            <ChatStream
              channel={activeChannel}
              messages={channelMessages}
              uploadTasks={cloud.uploadTasks}
              isVaultUnlocked={vault.isUnlocked}
              hasVaultOnDrive={vault.hasVaultOnDrive}
              vaultLoading={vault.vaultLoading}
              vaultError={vault.vaultError}
              masterPassword={vault.getMasterPassword()}
              getValidToken={cloud.getValidToken}
              onOpenMobileMenu={() => setMobileMenuOpen(true)}
              onSetupVault={vault.setupVault}
              onUnlockVault={vault.unlockVault}
              onSendMessage={handleSendMessage}
              onUploadFile={handleUploadFile}
              onTogglePin={handleTogglePin}
              onDeleteMessage={handleDeleteMessage}
              onToggleShare={handleToggleShare}
              onPreviewAttachment={setPreviewAttachment}
              onPauseUpload={cloud.pauseUpload}
              onResumeUpload={cloud.resumeUpload}
              onCancelUpload={cloud.cancelUpload}
              wallpaper={uiPrefs.wallpaper}
              customWallpaper={uiPrefs.customWallpaper}
              wallpaperDim={uiPrefs.wallpaperDim}
            />
          )}
        </div>
      </div>

      {themeModalOpen && (
        <ThemeCustomizerModal
          prefs={uiPrefs}
          syncNote={syncStatus}
          onManualSync={() => {
            setSyncStatus('Đang đồng bộ từ Drive...');
            void cloud
              .syncConfigFromDrive(true)
              .then(() => {
                setSyncStatus('Đã kiểm tra đồng bộ từ Drive');
              })
              .catch(() => {
                setSyncStatus('Không thể đồng bộ từ Drive');
              });
          }}
          onChange={handleUiPrefsChange}
          onClose={() => setThemeModalOpen(false)}
        />
      )}

      {previewAttachment && (
        <FilePreviewModal
          attachment={previewAttachment}
          getValidToken={cloud.getValidToken}
          masterPassword={vault.getMasterPassword()}
          onClose={() => setPreviewAttachment(null)}
        />
      )}
    </div>
  );
}
export default App;
