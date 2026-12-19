import { useState } from 'react';
import {
  Cloud,
  Hash,
  KeyRound,
  Lock,
  LogOut,
  Moon,
  Palette,
  Plus,
  RefreshCw,
  Sun,
  X,
} from 'lucide-react';
import type { Channel, UserProfile } from '../types/mycloud';
import type { StorageQuota } from '../services/driveClient';
import { formatBytes } from '../services/markdownParser';

interface SidebarProps {
  channels: Channel[];
  activeView: string;
  user: UserProfile;
  quota: StorageQuota;
  isDark: boolean;
  isVaultUnlocked: boolean;
  isOpenMobile: boolean;
  onCloseMobile: () => void;
  onSelectView: (viewId: string) => void;
  onCreateChannel: (name: string, isLocked: boolean) => Promise<void>;
  onToggleTheme: () => void;
  onLockVault: () => void;
  onSwitchAccount: () => Promise<void>;
  onSignOut: () => void;
  onRefreshQuota?: () => Promise<void>;
  onOpenThemeCustomizer?: () => void;
  myCloudBytes?: number;
  onOpenStorage?: () => void;
}

export function Sidebar({
  channels,
  activeView,
  user,
  quota,
  isDark,
  isVaultUnlocked,
  isOpenMobile,
  onCloseMobile,
  onSelectView,
  onCreateChannel,
  onToggleTheme,
  onLockVault,
  onSwitchAccount,
  onSignOut,
  onRefreshQuota,
  onOpenThemeCustomizer,
  myCloudBytes,
  onOpenStorage,
}: SidebarProps) {
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newLocked, setNewLocked] = useState(false);
  const [showQuotaDetail, setShowQuotaDetail] = useState(false);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim()) return;
    await onCreateChannel(newName, newLocked);
    setNewName('');
    setNewLocked(false);
    setCreating(false);
    onCloseMobile();
  };

  const selectAndClose = (id: string) => {
    onSelectView(id);
    onCloseMobile();
  };

  const quotaText =
    quota.limit > 0
      ? `${formatBytes(quota.usage)} / ${formatBytes(quota.limit)}`
      : formatBytes(quota.usage);
  const quotaPct =
    quota.limit > 0 ? Math.min(100, Math.round((quota.usage / quota.limit) * 100)) : 0;
  const freeBytes = Math.max(0, quota.limit - quota.usage);
  const barColor =
    quotaPct >= 95 ? 'bg-red-500' : quotaPct >= 80 ? 'bg-amber-400' : 'bg-[var(--mc-accent)]';

  return (
    <>
      {isOpenMobile && (
        <div
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
          onClick={onCloseMobile}
          aria-hidden="true"
        />
      )}

      <aside
        className={`fixed md:static inset-y-0 left-0 z-40 w-[240px] shrink-0 flex flex-col border-r border-[var(--mc-border)] bg-[var(--mc-surface)] transition-transform duration-200 ${
          isOpenMobile ? 'translate-x-0' : '-translate-x-full md:translate-x-0'
        }`}
      >
        {/* Top brand + add channel */}
        <div className="h-12 px-3 flex items-center justify-between border-b border-[var(--mc-border)]">
          <div className="flex items-center gap-2 min-w-0">
            <Cloud className="w-4 h-4 text-[var(--mc-accent)] shrink-0" />
            <span className="font-semibold text-sm truncate">MyCloud</span>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={() => setCreating((v) => !v)}
              title="Tạo kênh mới"
              aria-label="Tạo kênh mới"
              className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)] transition-colors"
            >
              <Plus className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onCloseMobile}
              aria-label="Đóng menu"
              className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] md:hidden"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Inline new channel form */}
        {creating && (
          <form
            onSubmit={handleCreate}
            className="p-2.5 border-b border-[var(--mc-border)] bg-[var(--mc-bg)]/60 space-y-2"
          >
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder="Tên kênh mới..."
              autoFocus
              className="w-full px-2.5 py-1.5 text-xs rounded-md bg-[var(--mc-surface)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
            />
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-1.5 text-[11px] text-[var(--mc-text-muted)] cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={newLocked}
                  onChange={(e) => setNewLocked(e.target.checked)}
                  className="accent-[var(--mc-accent)]"
                />
                <span>Khóa kênh</span>
              </label>
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => setCreating(false)}
                  className="px-2 py-1 text-[11px] text-[var(--mc-text-muted)] hover:text-[var(--mc-text)]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-2.5 py-1 text-[11px] rounded bg-[var(--mc-accent)] text-white hover:bg-[var(--mc-accent-hover)]"
                >
                  Tạo
                </button>
              </div>
            </div>
          </form>
        )}

        {/* Channels & Vault */}
        <nav className="flex-1 overflow-y-auto p-2 space-y-0.5">
          {channels.map((ch) => {
            const active = activeView === ch.id;
            return (
              <button
                key={ch.id}
                type="button"
                onClick={() => selectAndClose(ch.id)}
                className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-sm transition-colors ${
                  active
                    ? 'bg-[var(--mc-accent)]/20 text-[var(--mc-accent)] font-medium'
                    : 'text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]'
                }`}
              >
                <Hash className="w-4 h-4 shrink-0 opacity-75" />
                <span className="truncate flex-1">{ch.name}</span>
                {ch.isLocked && <Lock className="w-3.5 h-3.5 shrink-0 opacity-70" />}
              </button>
            );
          })}

          <div className="pt-2 mt-2 border-t border-[var(--mc-border)]">
            <button
              type="button"
              onClick={() => selectAndClose('vault')}
              className={`w-full flex items-center gap-2 px-2.5 py-2 rounded-lg text-left text-sm transition-colors ${
                activeView === 'vault'
                  ? 'bg-[var(--mc-accent)]/20 text-[var(--mc-accent)] font-medium'
                  : 'text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]'
              }`}
            >
              <KeyRound className="w-4 h-4 shrink-0" />
              <span className="truncate flex-1">Kho Mật Khẩu</span>
              {!isVaultUnlocked && <Lock className="w-3.5 h-3.5 shrink-0 opacity-60" />}
            </button>
          </div>
        </nav>

        {/* Minimal footer with Drive quota meter */}
        <div className="p-2.5 border-t border-[var(--mc-border)] space-y-2">
          <div className="px-1 space-y-1">
            <button
              type="button"
              onClick={() => {
                setShowQuotaDetail((v) => !v);
                if (onRefreshQuota) void onRefreshQuota();
              }}
              title="Bấm để xem chi tiết & đo lại dung lượng Drive"
              className="w-full flex items-center justify-between text-[11px] text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] transition-colors"
            >
              <span className="truncate max-w-[115px]" title={user.email}>
                {user.email}
              </span>
              <span className="shrink-0 font-mono">{quotaText}</span>
            </button>
            {quota.limit > 0 && (
              <div className="h-1 w-full rounded-full bg-black/25 overflow-hidden">
                <div
                  className={`h-full ${barColor} transition-all duration-300`}
                  style={{ width: `${quotaPct}%` }}
                />
              </div>
            )}
            {showQuotaDetail && (
              <div className="pt-1 text-[10px] text-[var(--mc-text-muted)] space-y-0.5 font-mono">
                <div className="flex justify-between">
                  <span>Drive:</span>
                  <span>{formatBytes(quota.usageInDrive)}</span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onOpenStorage?.();
                    onCloseMobile();
                  }}
                  className={`w-full flex justify-between transition-colors ${
                    activeView === 'storage'
                      ? 'text-[var(--mc-accent)] font-semibold'
                      : 'hover:text-[var(--mc-text)]'
                  }`}
                >
                  <span>My Cloud:</span>
                  <span>{formatBytes(myCloudBytes ?? 0)}</span>
                </button>
                <div className="flex justify-between">
                  <span>Thùng rác:</span>
                  <span>{formatBytes(quota.usageInDriveTrash)}</span>
                </div>
                {quota.limit > 0 && (
                  <div className="flex justify-between text-emerald-400">
                    <span>Còn trống · {100 - quotaPct}%:</span>
                    <span>{formatBytes(freeBytes)}</span>
                  </div>
                )}
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-1">
            <button
              type="button"
              onClick={onToggleTheme}
              title={isDark ? 'Chuyển Light Mode' : 'Chuyển Dark Mode'}
              aria-label="Đổi giao diện Sáng/Tối"
              className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)] transition-colors"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            {onOpenThemeCustomizer && (
              <button
                type="button"
                onClick={onOpenThemeCustomizer}
                title="Tùy chỉnh giao diện"
                aria-label="Tùy chỉnh giao diện"
                className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-accent)] hover:bg-[var(--mc-surface-hover)] transition-colors"
              >
                <Palette className="w-4 h-4" />
              </button>
            )}

            {isVaultUnlocked && (
              <button
                type="button"
                onClick={onLockVault}
                title="Khóa ngay Kho Mật Khẩu"
                aria-label="Khóa ngay Kho Mật Khẩu"
                className="p-1.5 rounded-md text-amber-400 hover:bg-[var(--mc-surface-hover)] transition-colors"
              >
                <Lock className="w-4 h-4" />
              </button>
            )}

            <button
              type="button"
              onClick={() => void onSwitchAccount()}
              title="Đổi tài khoản Google"
              aria-label="Đổi tài khoản Google"
              className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)] transition-colors"
            >
              <RefreshCw className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onSignOut}
              title="Đăng xuất"
              aria-label="Đăng xuất"
              className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-red-400 hover:bg-[var(--mc-surface-hover)] transition-colors"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>
    </>
  );
}
