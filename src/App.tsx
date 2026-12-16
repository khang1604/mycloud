import { useEffect, useState } from 'react';
import type { AttachmentMeta, ChatMessage } from './types/mycloud';
import { useMyCloud } from './hooks/useMyCloud';
import { useSecurityVault } from './hooks/useSecurityVault';
import { extractHashtags } from './services/markdownParser';
import { deleteDriveFile } from './services/driveClient';
import { AuthScreen } from './components/AuthScreen';
import { Sidebar } from './components/Sidebar';
import { ChatStream } from './components/ChatStream';
import { PasswordVaultView } from './components/PasswordVaultView';
import { FilePreviewModal } from './components/FilePreviewModal';
import { ThemeCustomizerModal } from './components/ThemeCustomizerModal';
import {
  applyUiPrefs,
  loadUiPrefs,
  saveUiPrefs,
  THEME_PRESETS,
  type UiPreferences,
} from './services/uiTheme';

export function App() {
  const cloud = useMyCloud();
  const vault = useSecurityVault(cloud.getValidToken, cloud.folders?.rootId ?? null);

  const [uiPrefs, setUiPrefs] = useState<UiPreferences>(() => loadUiPrefs());
  const [themeModalOpen, setThemeModalOpen] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [previewAttachment, setPreviewAttachment] = useState<AttachmentMeta | null>(null);

  useEffect(() => {
    applyUiPrefs(uiPrefs);
    saveUiPrefs(uiPrefs);
  }, [uiPrefs]);

  const activePreset = THEME_PRESETS.find((p) => p.id === uiPrefs.preset) ?? THEME_PRESETS[0];
  const isDark = activePreset.isDark;

  if (!cloud.user) {
    return (
      <AuthScreen
        initialClientId={cloud.clientId}
        isLoading={cloud.isAuthLoading}
        error={cloud.authError}
        onSignIn={async (cid, guest) => {
          await cloud.signIn(cid, guest);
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
          setUiPrefs((prev) => ({
            ...prev,
            preset: isDark ? 'clean-light' : 'telegram-dark',
          }))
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
          onChange={setUiPrefs}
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
