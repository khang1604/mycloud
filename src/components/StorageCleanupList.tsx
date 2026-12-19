import { useMemo, useState } from 'react';
import {
  AlignLeft,
  ArrowDownWideNarrow,
  ArrowLeft,
  Eye,
  FileText,
  Image,
  Link2,
  Menu,
  Music,
  Search,
  Trash2,
  Video,
  X,
} from 'lucide-react';
import type { AttachmentMeta, ChatMessage } from '../types/mycloud';
import { containsUrl, formatBytes } from '../services/markdownParser';
import {
  classifyAttachment,
  filterStorageMessages,
  getMessageByteSize,
  type StorageCategoryTab,
  type StorageSortBy,
} from '../services/storageStats';

interface StorageCleanupListProps {
  messages: ChatMessage[];
  channelNameById: Map<string, string>;
  activeTab: StorageCategoryTab;
  onTabChange: (tab: StorageCategoryTab) => void;
  onBackToSummary: () => void;
  onOpenMobileMenu: () => void;
  onPreviewAttachment: (att: AttachmentMeta) => void;
  onDeleteMessages: (msgs: ChatMessage[]) => Promise<void>;
}

const CLEANUP_TABS: Array<{ id: StorageCategoryTab; label: string }> = [
  { id: 'all', label: 'Tất cả' },
  { id: 'image', label: 'Ảnh' },
  { id: 'video', label: 'Video' },
  { id: 'file', label: 'File' },
  { id: 'other', label: 'Khác' },
];

function renderItemIcon(msg: ChatMessage) {
  if (msg.attachment) {
    const cat = classifyAttachment(msg.attachment.mimeType, msg.attachment.name);
    if (cat === 'image') return <Image className="w-4 h-4 text-sky-400 shrink-0" />;
    if (cat === 'video') return <Video className="w-4 h-4 text-violet-400 shrink-0" />;
    if (cat === 'other') return <Music className="w-4 h-4 text-emerald-400 shrink-0" />;
    return <FileText className="w-4 h-4 text-[var(--mc-accent)] shrink-0" />;
  }
  if (containsUrl(msg.text)) return <Link2 className="w-4 h-4 text-sky-400 shrink-0" />;
  return <AlignLeft className="w-4 h-4 text-[var(--mc-text-muted)] shrink-0" />;
}

export function StorageCleanupList({
  messages,
  channelNameById,
  activeTab,
  onTabChange,
  onBackToSummary,
  onOpenMobileMenu,
  onPreviewAttachment,
  onDeleteMessages,
}: StorageCleanupListProps) {
  const [sortBy, setSortBy] = useState<StorageSortBy>('size');
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedIds, setSelectedIds] = useState<Set<string>>(() => new Set());
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  const visibleMessages = useMemo(
    () => filterStorageMessages(messages, activeTab, sortBy, searchQuery),
    [messages, activeTab, sortBy, searchQuery],
  );

  const selectedMessages = useMemo(
    () => messages.filter((m) => selectedIds.has(m.id)),
    [messages, selectedIds],
  );

  const selectedBytes = useMemo(
    () => selectedMessages.reduce((sum, m) => sum + getMessageByteSize(m), 0),
    [selectedMessages],
  );

  const allVisibleSelected =
    visibleMessages.length > 0 && visibleMessages.every((m) => selectedIds.has(m.id));

  const handleTabClick = (tab: StorageCategoryTab) => {
    setConfirmingDelete(false);
    setDeleteError(null);
    onTabChange(tab);
  };

  const toggleId = (id: string) => {
    setConfirmingDelete(false);
    setDeleteError(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleSelectAll = () => {
    setConfirmingDelete(false);
    setDeleteError(null);
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (allVisibleSelected) {
        visibleMessages.forEach((m) => next.delete(m.id));
      } else {
        visibleMessages.forEach((m) => next.add(m.id));
      }
      return next;
    });
  };

  const handleConfirmDelete = async () => {
    if (selectedMessages.length === 0 || deleting) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await onDeleteMessages(selectedMessages);
      setSelectedIds(new Set());
      setConfirmingDelete(false);
    } catch (err) {
      setDeleteError(err instanceof Error ? err.message : 'Không thể xóa mục đã chọn');
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[var(--mc-bg)]">
      <header className="h-12 px-3 border-b border-[var(--mc-border)] bg-[var(--mc-surface)] flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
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
            onClick={onBackToSummary}
            aria-label="Quay lại thống kê"
            className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <h1 className="text-sm font-semibold truncate">Dọn dẹp My Cloud</h1>
        </div>

        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={() => setSortBy((s) => (s === 'size' ? 'newest' : 'size'))}
            aria-label="Đổi thứ tự sắp xếp"
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-[var(--mc-surface-hover)] text-[var(--mc-text)] hover:bg-[var(--mc-accent)]/20 transition-colors"
          >
            <ArrowDownWideNarrow className="w-3.5 h-3.5" />
            <span>{sortBy === 'size' ? 'Nặng nhất' : 'Mới nhất'}</span>
          </button>
          <button
            type="button"
            onClick={() => setSearchOpen((v) => !v)}
            aria-label="Tìm kiếm dữ liệu"
            className={`p-1.5 rounded-md transition-colors ${
              searchOpen
                ? 'bg-[var(--mc-accent)]/20 text-[var(--mc-accent)]'
                : 'text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]'
            }`}
          >
            <Search className="w-4 h-4" />
          </button>
        </div>
      </header>

      <div className="flex items-center gap-1 px-3 border-b border-[var(--mc-border)] bg-[var(--mc-surface)]/80 overflow-x-auto shrink-0">
        {CLEANUP_TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => handleTabClick(tab.id)}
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

      {searchOpen && (
        <div className="px-3 py-2 border-b border-[var(--mc-border)] bg-[var(--mc-surface)]/80 shrink-0">
          <div className="relative">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Tìm tệp hoặc nội dung..."
              autoFocus
              className="w-full px-3 py-1.5 pr-8 text-xs rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Xóa tìm kiếm"
                className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--mc-text-muted)] hover:text-[var(--mc-text)]"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      )}

      {visibleMessages.length > 0 && (
        <div className="px-4 py-2 border-b border-[var(--mc-border)] flex items-center justify-between text-xs text-[var(--mc-text-muted)] shrink-0">
          <label className="inline-flex items-center gap-2 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={allVisibleSelected}
              onChange={toggleSelectAll}
              className="rounded border-[var(--mc-border)] accent-[var(--mc-accent)]"
            />
            <span>Chọn tất cả</span>
          </label>
          <span className="font-mono">{visibleMessages.length} mục</span>
        </div>
      )}

      <div className="flex-1 overflow-y-auto divide-y divide-[var(--mc-border)]">
        {visibleMessages.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-[var(--mc-text-muted)] px-4">
            Không có dữ liệu phù hợp
          </div>
        ) : (
          visibleMessages.map((msg) => {
            const label = msg.attachment?.name || msg.text || 'Tin nhắn';
            const channelName = channelNameById.get(msg.channelId) ?? msg.channelId;
            const size = getMessageByteSize(msg);
            const dateLabel = new Date(msg.createdAt).toLocaleDateString('vi-VN');
            const checked = selectedIds.has(msg.id);

            return (
              <div
                key={msg.id}
                className={`px-4 py-2.5 flex items-center gap-3 hover:bg-[var(--mc-surface-hover)]/60 transition-colors ${
                  checked ? 'bg-[var(--mc-accent)]/10' : ''
                }`}
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => toggleId(msg.id)}
                  aria-label={`Chọn ${label}`}
                  className="rounded border-[var(--mc-border)] accent-[var(--mc-accent)] shrink-0"
                />
                {renderItemIcon(msg)}
                <div className="flex-1 min-w-0">
                  <p className="text-xs font-medium text-[var(--mc-text)] truncate">{label}</p>
                  <p className="text-[11px] text-[var(--mc-text-muted)] font-mono truncate">
                    #{channelName} · {formatBytes(size)} · {dateLabel}
                  </p>
                </div>
                {msg.attachment && (
                  <button
                    type="button"
                    onClick={() => onPreviewAttachment(msg.attachment!)}
                    aria-label="Xem trước"
                    className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)] shrink-0"
                  >
                    <Eye className="w-4 h-4" />
                  </button>
                )}
              </div>
            );
          })
        )}
      </div>

      {deleteError && (
        <div className="px-4 py-2 bg-red-500/15 border-t border-red-500/30 text-xs text-red-300 shrink-0">
          {deleteError}
        </div>
      )}

      {selectedMessages.length > 0 && (
        <div className="px-4 py-2.5 border-t border-[var(--mc-border)] bg-[var(--mc-surface)] flex flex-wrap items-center justify-between gap-2 shrink-0">
          <span className="text-xs font-mono text-[var(--mc-text)]">
            Đã chọn · {selectedMessages.length} mục · {formatBytes(selectedBytes)}
          </span>
          {!confirmingDelete ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setSelectedIds(new Set());
                  setConfirmingDelete(false);
                }}
                className="px-2.5 py-1 rounded-md text-xs text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]"
              >
                Bỏ chọn
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(true)}
                className="inline-flex items-center gap-1 px-3 py-1 rounded-md text-xs bg-red-500/20 text-red-300 hover:bg-red-500/30 font-medium"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Xóa đã chọn</span>
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="text-xs text-red-300">Xóa vĩnh viễn khỏi Drive?</span>
              <button
                type="button"
                onClick={() => setConfirmingDelete(false)}
                disabled={deleting}
                className="px-2.5 py-1 rounded-md text-xs text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)] disabled:opacity-50"
              >
                Hủy
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDelete()}
                disabled={deleting}
                className="px-3 py-1 rounded-md text-xs bg-red-600 hover:bg-red-500 text-white font-medium disabled:opacity-60"
              >
                {deleting ? 'Đang xóa...' : 'Xác nhận xóa'}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
