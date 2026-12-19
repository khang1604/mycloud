import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Copy, Download, Eye, Image, Pin, Trash2 } from 'lucide-react';
import type { ChatMessage } from '../types/mycloud';

export interface MessageContextMenuProps {
  message: ChatMessage;
  x: number;
  y: number;
  isImage: boolean;
  selectedText: string;
  onClose: () => void;
  onPreview?: () => void;
  onCopyText?: () => void;
  onCopyImage?: () => void;
  onDownload?: () => void;
  onTogglePin: () => void;
  onDelete: () => void;
}

const MENU_WIDTH = 196;
const MENU_ESTIMATED_HEIGHT = 240;
const MENU_MARGIN = 8;

function clampPosition(x: number, y: number, width: number, height: number) {
  const maxX = Math.max(MENU_MARGIN, window.innerWidth - width - MENU_MARGIN);
  const maxY = Math.max(MENU_MARGIN, window.innerHeight - height - MENU_MARGIN);
  return {
    left: Math.min(Math.max(x, MENU_MARGIN), maxX),
    top: Math.min(Math.max(y, MENU_MARGIN), maxY),
  };
}

export function MessageContextMenu({
  message,
  x,
  y,
  isImage,
  selectedText,
  onClose,
  onPreview,
  onCopyText,
  onCopyImage,
  onDownload,
  onTogglePin,
  onDelete,
}: MessageContextMenuProps) {
  const menuRef = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState(() =>
    clampPosition(x, y, MENU_WIDTH, MENU_ESTIMATED_HEIGHT),
  );

  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width > 0 && rect.height > 0) {
      setPos(clampPosition(x, y, rect.width, rect.height));
    }
  }, [x, y]);

  useEffect(() => {
    const handlePointerDown = (e: PointerEvent) => {
      if (!menuRef.current?.contains(e.target as Node)) {
        onClose();
      }
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    const handleDismiss = () => onClose();

    window.addEventListener('pointerdown', handlePointerDown);
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('resize', handleDismiss);
    window.addEventListener('scroll', handleDismiss, true);
    return () => {
      window.removeEventListener('pointerdown', handlePointerDown);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('resize', handleDismiss);
      window.removeEventListener('scroll', handleDismiss, true);
    };
  }, [onClose]);

  const runAction = (fn?: () => void) => {
    fn?.();
    onClose();
  };

  const canCopyText = Boolean((selectedText || message.text) && onCopyText);

  return (
    <div
      ref={menuRef}
      role="menu"
      style={{ left: `${pos.left}px`, top: `${pos.top}px`, minWidth: `${MENU_WIDTH}px` }}
      className="fixed z-50 py-1.5 rounded-xl bg-[var(--mc-surface)] border border-[var(--mc-border)] shadow-xl text-xs text-[var(--mc-text)] select-none"
    >
      {message.attachment && onPreview && (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(onPreview)}
          className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-[var(--mc-surface-hover)] transition-colors"
        >
          <Eye className="w-3.5 h-3.5 text-[var(--mc-text-muted)]" />
          <span>Xem trước</span>
        </button>
      )}
      {isImage && onCopyImage && (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(onCopyImage)}
          className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-[var(--mc-surface-hover)] transition-colors"
        >
          <Image className="w-3.5 h-3.5 text-[var(--mc-text-muted)]" />
          <span>Sao chép ảnh</span>
        </button>
      )}
      {canCopyText && (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(onCopyText)}
          className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-[var(--mc-surface-hover)] transition-colors"
        >
          <Copy className="w-3.5 h-3.5 text-[var(--mc-text-muted)]" />
          <span>Sao chép</span>
        </button>
      )}
      {message.attachment && onDownload && (
        <button
          type="button"
          role="menuitem"
          onClick={() => runAction(onDownload)}
          className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-[var(--mc-surface-hover)] transition-colors"
        >
          <Download className="w-3.5 h-3.5 text-[var(--mc-text-muted)]" />
          <span>Tải xuống</span>
        </button>
      )}
      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(onTogglePin)}
        className="w-full px-3 py-2 flex items-center gap-2.5 text-left hover:bg-[var(--mc-surface-hover)] transition-colors"
      >
        <Pin className="w-3.5 h-3.5 text-[var(--mc-text-muted)]" />
        <span>{message.isPinned ? 'Bỏ ghim' : 'Ghim'}</span>
      </button>

      <div className="my-1 border-t border-[var(--mc-border)]" />

      <button
        type="button"
        role="menuitem"
        onClick={() => runAction(onDelete)}
        className="w-full px-3 py-2 flex items-center gap-2.5 text-left text-red-400 hover:bg-red-500/15 transition-colors"
      >
        <Trash2 className="w-3.5 h-3.5" />
        <span>Xóa</span>
      </button>
    </div>
  );
}
