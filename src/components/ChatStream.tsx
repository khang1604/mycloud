import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Download,
  File as FileIcon,
  Hash,
  Image as ImageIcon,
  List,
  Lock,
  Menu,
  Mic,
  Paperclip,
  Pause,
  Pin,
  Play,
  Search,
  Send,
  Shield,
  Square,
  X,
} from 'lucide-react';
import type {
  AttachmentMeta,
  Channel,
  ChatMessage,
  UploadTask,
} from '../types/mycloud';
import type { ChatWallpaper } from '../services/uiTheme';
import { formatBytes, parseMessageText } from '../services/markdownParser';
import { fetchDriveBlob } from '../services/driveClient';
import { decryptBinaryFile } from '../services/cryptoVault';
import {
  classifyAttachment,
  computeStorageBreakdown,
  matchesChatTab,
  type ChatTab,
} from '../services/storageStats';
import { VaultUnlockGate } from './PasswordVaultView';
import { MessageContextMenu } from './MessageContextMenu';
import { StorageLibraryView } from './StorageLibraryView';

interface ChatStreamProps {
  channel: Channel;
  messages: ChatMessage[];
  uploadTasks: UploadTask[];
  isVaultUnlocked: boolean;
  hasVaultOnDrive: boolean;
  vaultLoading: boolean;
  vaultError: string | null;
  masterPassword: string | null;
  getValidToken: () => Promise<string>;
  onOpenMobileMenu: () => void;
  onSetupVault: (pw: string) => Promise<void>;
  onUnlockVault: (pw: string) => Promise<void>;
  onSendMessage: (text: string) => Promise<void>;
  onUploadFile: (file: File, caption: string, encryptFile: boolean) => Promise<void>;
  onTogglePin: (id: string) => Promise<void>;
  onDeleteMessage: (msg: ChatMessage) => Promise<void>;
  onDeleteMessages?: (msgs: ChatMessage[]) => Promise<void>;
  onToggleShare: (msg: ChatMessage) => Promise<void>;
  onPreviewAttachment: (att: AttachmentMeta) => void;
  onPauseUpload: (id: string) => void;
  onResumeUpload: (id: string) => void;
  onCancelUpload: (id: string) => void;
  wallpaper?: ChatWallpaper;
  customWallpaper?: string;
  wallpaperDim?: number;
}

const CHAT_TABS: Array<{ id: ChatTab; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'image', label: 'Ảnh' },
  { id: 'video', label: 'Video' },
  { id: 'file', label: 'File' },
  { id: 'link', label: 'Link' },
  { id: 'text', label: 'Văn bản' },
  { id: 'other', label: 'Khác' },
];

const LONG_PRESS_MS = 450;
const thumbUrlCache = new Map<string, string>();

async function blobToPngBlob(blob: Blob): Promise<Blob> {
  if (blob.type === 'image/png') return blob;
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('IMAGE_DECODE_FAILED'));
      el.src = url;
    });
    const canvas = document.createElement('canvas');
    canvas.width = img.naturalWidth || img.width;
    canvas.height = img.naturalHeight || img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('CANVAS_UNAVAILABLE');
    ctx.drawImage(img, 0, 0);
    return await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((png) => {
        if (png) resolve(png);
        else reject(new Error('PNG_ENCODE_FAILED'));
      }, 'image/png');
    });
  } finally {
    URL.revokeObjectURL(url);
  }
}

function DriveImageThumb({
  attachment,
  getValidToken,
  masterPassword,
  hasCaption,
  onClick,
}: {
  attachment: AttachmentMeta;
  getValidToken: () => Promise<string>;
  masterPassword: string | null;
  hasCaption: boolean;
  onClick: () => void;
}) {
  const [src, setSrc] = useState<string | null>(() => thumbUrlCache.get(attachment.driveFileId) ?? null);

  useEffect(() => {
    if (src) return;
    if (attachment.isEncrypted && !masterPassword) return;
    let active = true;

    const load = async () => {
      try {
        const token = await getValidToken();
        let blob = await fetchDriveBlob(token, attachment.driveFileId);
        if (attachment.isEncrypted && masterPassword) {
          blob = await decryptBinaryFile(await blob.arrayBuffer(), masterPassword, attachment.mimeType);
        }
        const url = URL.createObjectURL(blob);
        thumbUrlCache.set(attachment.driveFileId, url);
        if (active) setSrc(url);
      } catch {
        // Fallback to compact file card if preview fetch fails
      }
    };

    void load();
    return () => {
      active = false;
    };
  }, [attachment, getValidToken, masterPassword, src]);

  if (!src) {
    return (
      <button
        type="button"
        onClick={onClick}
        className={`w-56 h-40 bg-black/25 flex items-center justify-center text-[11px] text-[var(--mc-text-muted)] ${
          hasCaption ? 'rounded-t-xl' : 'rounded-xl'
        }`}
      >
        Đang tải ảnh...
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={onClick}
      className={`block overflow-hidden ${hasCaption ? 'rounded-t-xl' : 'rounded-xl'}`}
    >
      <img
        src={src}
        alt={attachment.name}
        loading="lazy"
        className="block max-w-full max-h-[75vh] w-auto h-auto object-contain"
      />
    </button>
  );
}

export function ChatStream({
  channel,
  messages,
  uploadTasks,
  isVaultUnlocked,
  hasVaultOnDrive,
  vaultLoading,
  vaultError,
  masterPassword,
  getValidToken,
  onOpenMobileMenu,
  onSetupVault,
  onUnlockVault,
  onSendMessage,
  onUploadFile,
  onTogglePin,
  onDeleteMessage,
  onDeleteMessages,
  onPreviewAttachment,
  onPauseUpload,
  onResumeUpload,
  onCancelUpload,
  wallpaper = 'none',
  customWallpaper,
  wallpaperDim = 0.55,
}: ChatStreamProps) {
  const [text, setText] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterType, setFilterType] = useState<ChatTab>('all');
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [encryptFiles, setEncryptFiles] = useState(channel.isLocked);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);
  const [storageOpen, setStorageOpen] = useState(false);
  const [contextMenu, setContextMenu] = useState<{
    message: ChatMessage;
    x: number;
    y: number;
    isImage: boolean;
    selectedText: string;
  } | null>(null);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  const composerRef = useRef<HTMLTextAreaElement>(null);
  const mediaInputRef = useRef<HTMLInputElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const bottomRef = useRef<HTMLDivElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const recordTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    setEncryptFiles(channel.isLocked);
    setActiveTag(null);
    setSearchQuery('');
    setFilterType('all');
    setContextMenu(null);
    setStorageOpen(false);
    composerRef.current?.focus();
  }, [channel.id, channel.isLocked]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (longPressTimerRef.current) window.clearTimeout(longPressTimerRef.current);
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length, uploadTasks.length]);

  const channelMessages = useMemo(
    () => messages.filter((m) => m.channelId === channel.id),
    [messages, channel.id],
  );

  const channelBreakdown = useMemo(
    () => computeStorageBreakdown(channelMessages),
    [channelMessages],
  );

  const pinnedMessages = useMemo(
    () => channelMessages.filter((m) => m.isPinned),
    [channelMessages],
  );

  const filteredMessages = useMemo(() => {
    return channelMessages.filter((m) => {
      if (activeTag) {
        const hasTag = (m.tags ?? []).includes(activeTag.toLowerCase());
        if (!hasTag) return false;
      }
      if (!matchesChatTab(m, filterType)) return false;

      const q = searchQuery.trim().toLowerCase();
      if (!q) return true;
      return (
        m.text.toLowerCase().includes(q) ||
        (m.attachment?.name.toLowerCase().includes(q) ?? false)
      );
    });
  }, [channelMessages, activeTag, filterType, searchQuery]);

  const channelUploads = uploadTasks.filter((t) => t.channelId === channel.id);

  const handleSend = async () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setText('');
    if (composerRef.current) {
      composerRef.current.style.height = 'auto';
    }
    await onSendMessage(trimmed);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      void handleSend();
    }
  };

  const handleFilesSelected = (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    const caption = text.trim();
    if (caption) setText('');
    for (const file of Array.from(fileList)) {
      void onUploadFile(file, caption, channel.isLocked && encryptFiles);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = e.clipboardData?.files;
    if (items && items.length > 0) {
      e.preventDefault();
      handleFilesSelected(items);
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    handleFilesSelected(e.dataTransfer.files);
  };

  const startVoiceRecord = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const recorder = new MediaRecorder(stream);
      chunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };
      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const file = new File([blob], `voice-${Date.now()}.webm`, { type: blob.type });
        void onUploadFile(file, '', channel.isLocked && encryptFiles);
      };
      recorder.start();
      recorderRef.current = recorder;
      setRecording(true);
      setRecordSec(0);
      recordTimerRef.current = window.setInterval(() => {
        setRecordSec((s) => s + 1);
      }, 1000);
    } catch {
      alert('Không thể truy cập micro trên trình duyệt này.');
    }
  };

  const stopVoiceRecord = () => {
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    recorderRef.current?.stop();
    recorderRef.current = null;
    setRecording(false);
  };

  const showToast = (label: string) => {
    setToastMessage(label);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 1800);
  };

  const copyText = async (value: string, id: string) => {
    await navigator.clipboard.writeText(value);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 1500);
  };

  const copyImageAttachment = async (att: AttachmentMeta) => {
    try {
      const token = await getValidToken();
      let blob = await fetchDriveBlob(token, att.driveFileId);
      if (att.isEncrypted) {
        if (!masterPassword) {
          showToast('Cần mở khóa để sao chép ảnh mã hóa');
          return;
        }
        blob = await decryptBinaryFile(await blob.arrayBuffer(), masterPassword, att.mimeType);
      }
      const pngBlob = await blobToPngBlob(blob);
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })]);
      showToast('Đã sao chép ảnh');
    } catch {
      showToast('Không thể sao chép ảnh trên trình duyệt này');
    }
  };

  const openMessageMenu = (
    msg: ChatMessage,
    x: number,
    y: number,
    isImage: boolean,
  ) => {
    const selectedText = window.getSelection()?.toString().trim() ?? '';
    setContextMenu({ message: msg, x, y, isImage, selectedText });
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartRef.current = null;
  };

  const startLongPress = (
    e: React.TouchEvent<HTMLDivElement>,
    msg: ChatMessage,
    isImage: boolean,
  ) => {
    const touch = e.touches[0];
    if (!touch) return;
    cancelLongPress();
    touchStartRef.current = { x: touch.clientX, y: touch.clientY };
    const cx = touch.clientX;
    const cy = touch.clientY;
    longPressTimerRef.current = window.setTimeout(() => {
      openMessageMenu(msg, cx, cy, isImage);
    }, LONG_PRESS_MS);
  };

  const moveLongPress = (e: React.TouchEvent<HTMLDivElement>) => {
    const start = touchStartRef.current;
    const touch = e.touches[0];
    if (!start || !touch) return;
    if (Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 10) {
      cancelLongPress();
    }
  };

  const downloadAttachment = async (att: AttachmentMeta) => {
    const token = await getValidToken();
    let blob = await fetchDriveBlob(token, att.driveFileId);
    if (att.isEncrypted) {
      if (!masterPassword) {
        alert('Cần mở khóa Master Password để tải file mã hóa.');
        return;
      }
      blob = await decryptBinaryFile(await blob.arrayBuffer(), masterPassword, att.mimeType);
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = att.name;
    a.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 5000);
  };

  const handleBatchDelete = async (msgs: ChatMessage[]) => {
    if (onDeleteMessages) {
      await onDeleteMessages(msgs);
      return;
    }
    for (const m of msgs) {
      await onDeleteMessage(m);
    }
  };

  const isLockedGate = channel.isLocked && !isVaultUnlocked;

  if (storageOpen && !isLockedGate) {
    return (
      <StorageLibraryView
        channelName={channel.name}
        messages={channelMessages}
        breakdown={channelBreakdown}
        onOpenMobileMenu={onOpenMobileMenu}
        onBackToChat={() => setStorageOpen(false)}
        onPreviewAttachment={onPreviewAttachment}
        onDeleteMessages={handleBatchDelete}
      />
    );
  }

  return (
    <div
      className="flex-1 flex flex-col min-w-0 h-full relative bg-[var(--mc-bg)]"
      onDragOver={(e) => {
        e.preventDefault();
        if (!isLockedGate) setIsDragging(true);
      }}
      onDragLeave={() => setIsDragging(false)}
      onDrop={handleDrop}
    >
      {/* Ultra-compact Header */}
      <header className="h-12 px-3 flex items-center justify-between border-b border-[var(--mc-border)] bg-[var(--mc-surface)] shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Mở menu"
            className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] md:hidden"
          >
            <Menu className="w-4 h-4" />
          </button>
          <Hash className="w-4 h-4 text-[var(--mc-accent)] shrink-0" />
          <h1 className="text-sm font-semibold truncate">{channel.name}</h1>
          {channel.isLocked && <Lock className="w-3.5 h-3.5 text-amber-400 shrink-0" />}
          {activeTag && (
            <button
              type="button"
              onClick={() => setActiveTag(null)}
              className="ml-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--mc-accent)]/20 text-[var(--mc-accent)] text-[11px]"
            >
              <span>{activeTag}</span>
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            title="Tìm kiếm & Lọc"
            aria-label="Tìm kiếm và lọc"
            className={`p-1.5 rounded-md transition-colors ${
              searchOpen
                ? 'bg-[var(--mc-accent)]/20 text-[var(--mc-accent)]'
                : 'text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
          {!isLockedGate && (
            <button
              type="button"
              onClick={() => setStorageOpen(true)}
              title={`Dữ liệu #${channel.name}`}
              aria-label={`Dữ liệu #${channel.name}`}
              className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)] transition-colors"
            >
              <List className="w-4 h-4" />
            </button>
          )}
        </div>
      </header>

      {!isLockedGate && (
        <div className="flex items-center gap-1 px-3 border-b border-[var(--mc-border)] bg-[var(--mc-surface)]/80 overflow-x-auto shrink-0">
          {CHAT_TABS.map((tab) => {
            const active = filterType === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setFilterType(tab.id)}
                className={`px-3 py-2 text-xs whitespace-nowrap border-b-2 transition-colors ${
                  active
                    ? 'border-[var(--mc-accent)] text-[var(--mc-text)] font-medium'
                    : 'border-transparent text-[var(--mc-text-muted)] hover:text-[var(--mc-text)]'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>
      )}

      {/* Collapsible Search input */}
      {searchOpen && !isLockedGate && (
        <div className="px-3 py-2 border-b border-[var(--mc-border)] bg-[var(--mc-surface)]/80 shrink-0">
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Tìm tin nhắn hoặc tên file..."
            autoFocus
            className="w-full px-3 py-1.5 text-xs rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
          />
        </div>
      )}

      {/* Pinned banner (only if pinned messages exist) */}
      {!isLockedGate && pinnedMessages.length > 0 && (
        <div className="px-3 py-1.5 border-b border-[var(--mc-border)] bg-[var(--mc-surface)]/60 flex items-center justify-between gap-2 text-xs shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <Pin className="w-3.5 h-3.5 text-[var(--mc-accent)] shrink-0" />
            <span className="truncate text-[var(--mc-text-muted)]">
              {pinnedMessages[pinnedMessages.length - 1].text ||
                pinnedMessages[pinnedMessages.length - 1].attachment?.name}
            </span>
          </div>
          <span className="text-[10px] text-[var(--mc-text-muted)] shrink-0">
            {pinnedMessages.length} ghim
          </span>
        </div>
      )}

      {/* Locked Channel Gate */}
      {isLockedGate ? (
        <VaultUnlockGate
          hasVaultOnDrive={hasVaultOnDrive}
          loading={vaultLoading}
          error={vaultError}
          title={`Mở khóa #${channel.name}`}
          onSetup={onSetupVault}
          onUnlock={onUnlockVault}
        />
      ) : (
        <>
          {/* Message Feed */}
          <div
            className={`flex-1 overflow-y-auto px-3 md:px-6 py-4 space-y-2.5 bg-cover bg-center ${
              wallpaper === 'dots'
                ? 'mc-wallpaper-dots'
                : wallpaper === 'grid'
                  ? 'mc-wallpaper-grid'
                  : ''
            }`}
            style={
              wallpaper === 'custom' && customWallpaper
                ? {
                    backgroundImage: `linear-gradient(rgba(14, 22, 33, ${wallpaperDim}), rgba(14, 22, 33, ${wallpaperDim})), url(${customWallpaper})`,
                  }
                : undefined
            }
          >
            {filteredMessages.length === 0 && channelUploads.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-[var(--mc-text-muted)]">
                Thả file nặng, dán ảnh (Ctrl+V), hoặc gõ ghi chú để lưu lên Google Drive.
              </div>
            ) : (
              filteredMessages.map((msg) => {
                const isImage = Boolean(
                  msg.attachment &&
                    classifyAttachment(msg.attachment.mimeType, msg.attachment.name) === 'image',
                );
                const isImageOnly = isImage && !msg.text;
                const timeText = new Date(msg.createdAt).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit',
                });

                return (
                  <div key={msg.id} className="flex justify-end">
                    <div
                      onContextMenu={(e) => {
                        e.preventDefault();
                        e.stopPropagation();
                        openMessageMenu(msg, e.clientX, e.clientY, isImage);
                      }}
                      onTouchStart={(e) => startLongPress(e, msg, isImage)}
                      onTouchMove={moveLongPress}
                      onTouchEnd={cancelLongPress}
                      onTouchCancel={cancelLongPress}
                      className={
                        isImageOnly
                          ? 'relative max-w-[88%] md:max-w-[72%] rounded-xl text-[var(--mc-text)] select-none'
                          : isImage
                            ? 'relative max-w-[88%] md:max-w-[72%] rounded-xl overflow-hidden bg-[var(--mc-bubble-own)] text-[var(--mc-text)] shadow-sm'
                            : 'relative max-w-[85%] md:max-w-[70%] rounded-xl px-3.5 py-2 bg-[var(--mc-bubble-own)] text-[var(--mc-text)] shadow-sm'
                      }
                    >
                      {isImage && msg.attachment ? (
                        <DriveImageThumb
                          attachment={msg.attachment}
                          getValidToken={getValidToken}
                          masterPassword={masterPassword}
                          hasCaption={!isImageOnly}
                          onClick={() => onPreviewAttachment(msg.attachment!)}
                        />
                      ) : msg.attachment ? (
                        <div className="mb-1.5 rounded-lg bg-black/20 p-2.5 flex items-center justify-between gap-3">
                          <button
                            type="button"
                            onClick={() => onPreviewAttachment(msg.attachment!)}
                            className="flex items-center gap-2.5 min-w-0 text-left"
                          >
                            <div className="w-8 h-8 rounded-lg bg-[var(--mc-accent)]/25 flex items-center justify-center text-[var(--mc-accent)] shrink-0">
                              {msg.attachment.isEncrypted ? (
                                <Lock className="w-4 h-4 text-amber-400" />
                              ) : (
                                <FileIcon className="w-4 h-4" />
                              )}
                            </div>
                            <div className="min-w-0">
                              <p className="text-xs font-medium truncate max-w-[220px] sm:max-w-[300px]">
                                {msg.attachment.name}
                              </p>
                              <p className="text-[10px] text-[var(--mc-text-muted)]">
                                {formatBytes(msg.attachment.size)}
                                {msg.attachment.isEncrypted ? ' • Mã hóa' : ''}
                                {msg.attachment.isPublic ? ' • Công khai' : ''}
                              </p>
                            </div>
                          </button>

                          <div className="flex items-center gap-1 shrink-0">
                            {msg.attachment.isPublic && msg.attachment.webViewLink && (
                              <button
                                type="button"
                                onClick={() =>
                                  void copyText(msg.attachment!.webViewLink!, `s-${msg.id}`)
                                }
                                title="Copy link chia sẻ"
                                className="p-1.5 rounded-md text-emerald-400 hover:bg-black/20"
                              >
                                {copiedId === `s-${msg.id}` ? (
                                  <Check className="w-3.5 h-3.5" />
                                ) : (
                                  <Copy className="w-3.5 h-3.5" />
                                )}
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void downloadAttachment(msg.attachment!)}
                              title="Tải xuống"
                              className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-black/20"
                            >
                              <Download className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ) : null}

                      {isImageOnly ? (
                        <div className="absolute bottom-2 right-2 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/60 text-white/90 text-[10px] pointer-events-none">
                          {msg.attachment?.isEncrypted && (
                            <Lock className="w-2.5 h-2.5 text-amber-300" />
                          )}
                          {msg.isPinned && <Pin className="w-2.5 h-2.5" />}
                          <span>{timeText}</span>
                        </div>
                      ) : (
                        <div className={isImage ? 'px-3.5 py-2' : ''}>
                          {msg.text && (
                            <div className="text-sm leading-relaxed space-y-1.5 break-words">
                              {parseMessageText(msg.text).map((seg, idx) => {
                                if (seg.type === 'code') {
                                  const codeId = `c-${msg.id}-${idx}`;
                                  return (
                                    <div
                                      key={idx}
                                      className="rounded-lg bg-black/40 border border-white/10 overflow-hidden my-1"
                                    >
                                      <div className="flex items-center justify-between px-2.5 py-1 bg-white/5 text-[10px] text-[var(--mc-text-muted)]">
                                        <span>{seg.language}</span>
                                        <button
                                          type="button"
                                          onClick={() => void copyText(seg.content, codeId)}
                                          className="inline-flex items-center gap-1 hover:text-white"
                                        >
                                          {copiedId === codeId ? (
                                            <Check className="w-3 h-3 text-emerald-400" />
                                          ) : (
                                            <Copy className="w-3 h-3" />
                                          )}
                                          <span>Copy</span>
                                        </button>
                                      </div>
                                      <pre className="p-2.5 text-xs font-mono overflow-x-auto">
                                        <code>{seg.content}</code>
                                      </pre>
                                    </div>
                                  );
                                }
                                if (seg.type === 'link') {
                                  return (
                                    <a
                                      key={idx}
                                      href={seg.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="text-[#79b8ff] hover:underline break-all"
                                    >
                                      {seg.url}
                                    </a>
                                  );
                                }
                                if (seg.type === 'hashtag') {
                                  return (
                                    <button
                                      key={idx}
                                      type="button"
                                      onClick={() => setActiveTag(seg.tag.toLowerCase())}
                                      className="text-[#79b8ff] hover:underline font-medium"
                                    >
                                      {seg.tag}
                                    </button>
                                  );
                                }
                                return (
                                  <span key={idx} className="whitespace-pre-wrap">
                                    {seg.content}
                                  </span>
                                );
                              })}
                            </div>
                          )}

                          <div className="mt-1 flex items-center justify-end gap-1.5 text-[10px] text-[var(--mc-text-muted)]">
                            {isImage && msg.attachment?.isEncrypted && (
                              <Lock className="w-2.5 h-2.5 text-amber-400" />
                            )}
                            {msg.isPinned && <Pin className="w-2.5 h-2.5" />}
                            <span>{timeText}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })
            )}

            {/* Active Resumable Uploads */}
            {channelUploads.map((task) => {
              const pct =
                task.fileSize > 0
                  ? Math.min(100, Math.round((task.bytesUploaded / task.fileSize) * 100))
                  : 0;
              return (
                <div key={task.id} className="flex justify-end">
                  <div className="w-full max-w-sm rounded-xl px-3.5 py-2.5 bg-[var(--mc-surface)] border border-[var(--mc-border)] space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium truncate">{task.fileName}</span>
                      <div className="flex items-center gap-1 shrink-0">
                        {task.status === 'uploading' && (
                          <button
                            type="button"
                            onClick={() => onPauseUpload(task.id)}
                            title="Tạm dừng"
                            className="p-1 rounded hover:bg-[var(--mc-surface-hover)]"
                          >
                            <Pause className="w-3.5 h-3.5" />
                          </button>
                        )}
                        {task.status === 'paused' && (
                          <button
                            type="button"
                            onClick={() => onResumeUpload(task.id)}
                            title="Tiếp tục"
                            className="p-1 rounded hover:bg-[var(--mc-surface-hover)] text-[var(--mc-accent)]"
                          >
                            <Play className="w-3.5 h-3.5" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => onCancelUpload(task.id)}
                          title="Hủy"
                          className="p-1 rounded hover:bg-[var(--mc-surface-hover)] text-red-400"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="h-1.5 rounded-full bg-black/30 overflow-hidden">
                      <div
                        className="h-full bg-[var(--mc-accent)] transition-all duration-150"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[10px] text-[var(--mc-text-muted)]">
                      <span>
                        {formatBytes(task.bytesUploaded)} / {formatBytes(task.fileSize)} ({pct}%)
                      </span>
                      <span>
                        {task.status === 'error'
                          ? task.error
                          : task.status === 'paused'
                            ? 'Đã tạm dừng'
                            : `${formatBytes(task.speedBps)}/s`}
                      </span>
                    </div>
                  </div>
                </div>
              );
            })}
            <div ref={bottomRef} />
          </div>

          {/* Drag & Drop Overlay */}
          {isDragging && (
            <div className="absolute inset-0 z-20 bg-[var(--mc-bg)]/85 border-2 border-dashed border-[var(--mc-accent)] flex items-center justify-center pointer-events-none">
              <p className="text-sm font-medium text-[var(--mc-accent)]">
                Thả file vào đây để tải lên Google Drive
              </p>
            </div>
          )}

          {/* Sleek 1-line Bottom Composer with 2 Separate Attach Buttons */}
          <div className="px-3 py-2 border-t border-[var(--mc-border)] bg-[var(--mc-surface)] shrink-0">
            <input
              ref={mediaInputRef}
              type="file"
              accept="image/*,video/*"
              multiple
              className="hidden"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />
            <input
              ref={fileInputRef}
              type="file"
              multiple
              className="hidden"
              onChange={(e) => {
                handleFilesSelected(e.target.files);
                e.target.value = '';
              }}
            />

            <div className="flex items-end gap-1.5 max-w-4xl mx-auto">
              {/* 1-tap Image/Video button */}
              <button
                type="button"
                onClick={() => mediaInputRef.current?.click()}
                title="Gửi Ảnh / Video"
                aria-label="Gửi Ảnh hoặc Video"
                className="p-2 rounded-lg text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)] transition-colors shrink-0"
              >
                <ImageIcon className="w-4 h-4" />
              </button>

              {/* 1-tap Any File button */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                title="Gửi File"
                aria-label="Gửi File"
                className="p-2 rounded-lg text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)] transition-colors shrink-0"
              >
                <Paperclip className="w-4 h-4" />
              </button>

              {/* Optional file encryption toggle in locked channels */}
              {channel.isLocked && (
                <button
                  type="button"
                  onClick={() => setEncryptFiles((v) => !v)}
                  title={
                    encryptFiles
                      ? 'Đang bật mã hóa file (.mcenc)'
                      : 'Đang tắt mã hóa file (tải nhanh)'
                  }
                  className={`p-2 rounded-lg transition-colors shrink-0 ${
                    encryptFiles
                      ? 'text-amber-400 bg-amber-400/10'
                      : 'text-[var(--mc-text-muted)] hover:text-[var(--mc-text)]'
                  }`}
                >
                  <Shield className="w-4 h-4" />
                </button>
              )}

              <textarea
                ref={composerRef}
                value={text}
                onChange={(e) => {
                  setText(e.target.value);
                  e.target.style.height = 'auto';
                  e.target.style.height = `${Math.min(e.target.scrollHeight, 140)}px`;
                }}
                onKeyDown={handleKeyDown}
                onPaste={handlePaste}
                placeholder={`Nhắn vào #${channel.name}...`}
                rows={1}
                autoFocus
                className="flex-1 resize-none px-3 py-2 text-sm rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)] max-h-[140px]"
              />

              {recording ? (
                <button
                  type="button"
                  onClick={stopVoiceRecord}
                  title="Dừng & Gửi Voice Note"
                  className="flex items-center gap-1.5 px-2.5 py-2 rounded-lg bg-red-500 text-white text-xs font-medium shrink-0"
                >
                  <Square className="w-3.5 h-3.5 fill-current" />
                  <span>{recordSec}s</span>
                </button>
              ) : text.trim() ? (
                <button
                  type="button"
                  onClick={() => void handleSend()}
                  title="Gửi"
                  aria-label="Gửi tin nhắn"
                  className="p-2 rounded-lg bg-[var(--mc-accent)] hover:bg-[var(--mc-accent-hover)] text-white transition-colors shrink-0"
                >
                  <Send className="w-4 h-4" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void startVoiceRecord()}
                  title="Ghi âm Voice Note"
                  aria-label="Ghi âm Voice Note"
                  className="p-2 rounded-lg text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)] transition-colors shrink-0"
                >
                  <Mic className="w-4 h-4" />
                </button>
              )}
            </div>
          </div>
        </>
      )}

      {toastMessage && (
        <div className="pointer-events-none fixed bottom-20 left-1/2 -translate-x-1/2 z-50 px-3 py-1.5 rounded-full bg-black/80 text-white text-xs shadow-lg">
          {toastMessage}
        </div>
      )}

      {contextMenu && (
        <MessageContextMenu
          message={contextMenu.message}
          x={contextMenu.x}
          y={contextMenu.y}
          isImage={contextMenu.isImage}
          selectedText={contextMenu.selectedText}
          onClose={() => setContextMenu(null)}
          onPreview={
            contextMenu.message.attachment
              ? () => onPreviewAttachment(contextMenu.message.attachment!)
              : undefined
          }
          onCopyImage={
            contextMenu.isImage && contextMenu.message.attachment
              ? () => void copyImageAttachment(contextMenu.message.attachment!)
              : undefined
          }
          onCopyText={
            contextMenu.selectedText || contextMenu.message.text
              ? () => {
                  const val = contextMenu.selectedText || contextMenu.message.text;
                  void navigator.clipboard.writeText(val).then(() => showToast('Đã sao chép'));
                }
              : undefined
          }
          onDownload={
            contextMenu.message.attachment
              ? () => void downloadAttachment(contextMenu.message.attachment!)
              : undefined
          }
          onTogglePin={() => void onTogglePin(contextMenu.message.id)}
          onDelete={() => void onDeleteMessage(contextMenu.message)}
        />
      )}
    </div>
  );
}
