import { useMemo, useState, type ReactNode } from 'react';
import { ArrowLeft, FileText, Image, LayoutGrid, Menu, Video } from 'lucide-react';
import type { AttachmentMeta, Channel, ChatMessage } from '../types/mycloud';
import { formatBytes } from '../services/markdownParser';
import type { StorageBreakdown, StorageCategoryTab } from '../services/storageStats';
import { StorageCleanupList } from './StorageCleanupList';

interface StorageLibraryViewProps {
  messages: ChatMessage[];
  channels: Channel[];
  breakdown: StorageBreakdown;
  onOpenMobileMenu: () => void;
  onBackToChat: () => void;
  onPreviewAttachment: (att: AttachmentMeta) => void;
  onDeleteMessages: (msgs: ChatMessage[]) => Promise<void>;
}

export function StorageLibraryView({
  messages,
  channels,
  breakdown,
  onOpenMobileMenu,
  onBackToChat,
  onPreviewAttachment,
  onDeleteMessages,
}: StorageLibraryViewProps) {
  const [mode, setMode] = useState<'summary' | 'cleanup'>('summary');
  const [activeTab, setActiveTab] = useState<StorageCategoryTab>('all');

  const channelNameById = useMemo(() => {
    const map = new Map<string, string>();
    for (const ch of channels) {
      map.set(ch.id, ch.name);
    }
    return map;
  }, [channels]);

  if (mode === 'cleanup') {
    return (
      <StorageCleanupList
        messages={messages}
        channelNameById={channelNameById}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onBackToSummary={() => setMode('summary')}
        onOpenMobileMenu={onOpenMobileMenu}
        onPreviewAttachment={onPreviewAttachment}
        onDeleteMessages={onDeleteMessages}
      />
    );
  }

  const rows: Array<{
    id: StorageCategoryTab;
    label: string;
    bytes: number;
    icon: ReactNode;
  }> = [
    {
      id: 'image',
      label: 'Ảnh',
      bytes: breakdown.imageBytes,
      icon: <Image className="w-4 h-4 text-sky-400 shrink-0" />,
    },
    {
      id: 'video',
      label: 'Video',
      bytes: breakdown.videoBytes,
      icon: <Video className="w-4 h-4 text-violet-400 shrink-0" />,
    },
    {
      id: 'file',
      label: 'File',
      bytes: breakdown.fileBytes,
      icon: <FileText className="w-4 h-4 text-[var(--mc-accent)] shrink-0" />,
    },
    {
      id: 'other',
      label: 'Khác',
      bytes: breakdown.otherBytes,
      icon: <LayoutGrid className="w-4 h-4 text-[var(--mc-text-muted)] shrink-0" />,
    },
  ];

  const openCategory = (tab: StorageCategoryTab) => {
    setActiveTab(tab);
    setMode('cleanup');
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[var(--mc-bg)]">
      <header className="h-12 px-3 border-b border-[var(--mc-border)] bg-[var(--mc-surface)] flex items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Mở menu"
          className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] md:hidden"
        >
          <Menu className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onBackToChat}
          aria-label="Quay lại"
          className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]"
        >
          <ArrowLeft className="w-4 h-4" />
        </button>
        <h1 className="text-sm font-semibold truncate">Dữ liệu My Cloud</h1>
      </header>

      <div className="flex-1 overflow-y-auto p-4 md:p-6">
        <div className="max-w-lg w-full mx-auto rounded-2xl border border-[var(--mc-border)] bg-[var(--mc-surface)] overflow-hidden shadow-sm">
          <div className="px-4 py-3.5 border-b border-[var(--mc-border)] flex items-center justify-between gap-2">
            <span className="text-sm font-semibold text-[var(--mc-text)]">Dữ liệu My Cloud</span>
            <span className="text-sm font-mono font-semibold text-[var(--mc-accent)]">
              {formatBytes(breakdown.totalBytes)}
            </span>
          </div>

          <div className="divide-y divide-[var(--mc-border)]">
            {rows.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => openCategory(row.id)}
                className="w-full px-4 py-3 flex items-center justify-between gap-3 hover:bg-[var(--mc-surface-hover)] transition-colors text-left"
              >
                <span className="flex items-center gap-3 text-sm text-[var(--mc-text)]">
                  {row.icon}
                  <span>{row.label}</span>
                </span>
                <span className="text-xs font-mono text-[var(--mc-text-muted)]">
                  {formatBytes(row.bytes)}
                </span>
              </button>
            ))}
          </div>

          <div className="p-4 border-t border-[var(--mc-border)]">
            <button
              type="button"
              onClick={() => openCategory('all')}
              className="w-full py-2.5 px-4 rounded-xl bg-[var(--mc-surface-hover)] hover:bg-[var(--mc-accent)] text-sm font-medium text-[var(--mc-text)] hover:text-white transition-colors"
            >
              Xem và dọn dẹp
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
