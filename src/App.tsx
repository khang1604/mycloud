import { useCallback, useEffect, useRef, useState } from 'react';
import type { AttachmentMeta, ChatMessage } from './types/mycloud';
import { useMyCloud } from './hooks/useMyCloud';
import { useSecurityVault } from './hooks/useSecurityVault';
import { extractHashtags } from './services/markdownParser';
import { deleteDriveFile, fetchDriveBlob } from './services/driveClient';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { ChatStream } from './components/ChatStream';
import { PasswordVaultView } from './components/PasswordVaultView';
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
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<AttachmentMeta | null>(null);

  const uiPrefsRef = useRef<UiPreferences>(uiPrefs);
  uiPrefsRef.current = uiPrefs;
  const uiSyncTimerRef = useRef<number | null>(null);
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
      uiSyncTimerRef.current = window.setTimeout(() => {
        void cloud.saveAppConfig(synced);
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
        void cloud
          .uploadCustomWallpaper(wallpaperBlob, prevFileId)
          .then((newFileId) => {
            setUiPrefs((cur) => ({ ...cur, customWallpaperFileId: newFileId }));
            void cloud.saveAppConfig(toSyncedUiPrefs({ ...next, customWallpaperFileId: newFileId }));
          })
          .catch(() => {
            // Non-fatal: keep local wallpaper if upload fails
          });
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
        const token = await cloud.getValidToken();
        const blob = await fetchDriveBlob(token, targetFileId);
        const dataUrl = await blobToDataUrl(blob);
        if (!active) return;
        setUiPrefs((prev) =>
          prev.customWallpaperFileId === targetFileId
            ? { ...prev, customWallpaper: dataUrl }
            : prev,
        );
      } catch {
        // Non-fatal wallpaper download error
      }
    })();

    return () => {
      active = false;
    };
  }, [cloud.remoteUiPrefs, cloud.configLoaded, activeEmail, cloud.getValidToken]);

  const activePreset = THEME_PRESETS.find((p) => p.id === uiPrefs.preset) ?? THEME_PRESETS[0];
  const isDark = activePreset.isDark;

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
        onSignOut={() => {
          vault.lockVault();
          cloud.signOut();
        }}
      />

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

      {themeModalOpen && (
        <ThemeCustomizerModal
          prefs={uiPrefs}
          syncNote="Tự động lưu & đồng bộ đa thiết bị qua Drive (config.json)"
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
