import { useRef, useState } from 'react';
import {
  Check,
  Copy,
  Dices,
  Edit2,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  Menu,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { PasswordEntry } from '../types/mycloud';
import { generatePassword } from '../services/cryptoVault';
import { parseBrowserPasswordsCsv } from '../services/csvImport';

interface VaultUnlockGateProps {
  hasVaultOnDrive: boolean;
  loading: boolean;
  error: string | null;
  title?: string;
  onSetup: (masterPassword: string) => Promise<void>;
  onUnlock: (masterPassword: string) => Promise<void>;
}

export function VaultUnlockGate({
  hasVaultOnDrive,
  loading,
  error,
  title = 'Kho Mật Khẩu',
  onSetup,
  onUnlock,
}: VaultUnlockGateProps) {
  const [pw, setPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    if (!hasVaultOnDrive) {
      if (pw.length < 8) {
        setLocalError('Master Password cần ít nhất 8 ký tự');
        return;
      }
      if (pw !== confirmPw) {
        setLocalError('Hai mật khẩu không khớp');
        return;
      }
      await onSetup(pw);
    } else {
      await onUnlock(pw);
    }
    setPw('');
    setConfirmPw('');
  };

  return (
    <div className="flex-1 flex items-center justify-center p-4">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-xl border border-[var(--mc-border)] bg-[var(--mc-surface)] p-6 space-y-4"
      >
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-lg bg-[var(--mc-accent)]/15 flex items-center justify-center text-[var(--mc-accent)]">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-sm font-semibold">{title}</h2>
            <p className="text-xs text-[var(--mc-text-muted)]">
              {hasVaultOnDrive
                ? 'Nhập Master Password để giải mã (AES-256-GCM)'
                : 'Tạo Master Password lần đầu (không thể khôi phục nếu quên)'}
            </p>
          </div>
        </div>

        <input
          type="password"
          value={pw}
          onChange={(e) => setPw(e.target.value)}
          placeholder="Master Password..."
          autoFocus
          required
          className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
        />

        {!hasVaultOnDrive && (
          <input
            type="password"
            value={confirmPw}
            onChange={(e) => setConfirmPw(e.target.value)}
            placeholder="Nhập lại Master Password..."
            required
            className="w-full px-3 py-2 text-sm rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
          />
        )}

        {(localError || error) && (
          <p className="text-xs text-red-400">{localError || error}</p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="w-full py-2 rounded-lg bg-[var(--mc-accent)] hover:bg-[var(--mc-accent-hover)] text-white text-sm font-medium transition-colors disabled:opacity-50"
        >
          {loading ? 'Đang xử lý...' : hasVaultOnDrive ? 'Mở khóa' : 'Tạo Kho Bảo Mật'}
        </button>
      </form>
    </div>
  );
}

interface PasswordVaultViewProps {
  passwords: PasswordEntry[];
  hasVaultOnDrive: boolean;
  isUnlocked: boolean;
  loading: boolean;
  error: string | null;
  onOpenMobileMenu: () => void;
  onSetup: (pw: string) => Promise<void>;
  onUnlock: (pw: string) => Promise<void>;
  onLock: () => void;
  onAdd: (entry: Omit<PasswordEntry, 'id' | 'updatedAt'>) => Promise<void>;
  onUpdate: (id: string, patch: Partial<Omit<PasswordEntry, 'id'>>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
  onImportCsv?: (entries: Array<Omit<PasswordEntry, 'id' | 'updatedAt'>>) => Promise<number>;
}

export function PasswordVaultView({
  passwords,
  hasVaultOnDrive,
  isUnlocked,
  loading,
  error,
  onOpenMobileMenu,
  onSetup,
  onUnlock,
  onLock,
  onAdd,
  onUpdate,
  onDelete,
  onImportCsv,
}: PasswordVaultViewProps) {
  const [search, setSearch] = useState('');
  const [revealedIds, setRevealedIds] = useState<Set<string>>(new Set());
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [editing, setEditing] = useState<PasswordEntry | 'new' | null>(null);
  const [importStatus, setImportStatus] = useState<string | null>(null);
  const csvInputRef = useRef<HTMLInputElement>(null);

  const [title, setTitle] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [url, setUrl] = useState('');
  const [notes, setNotes] = useState('');

  const openEditor = (entry: PasswordEntry | 'new') => {
    setEditing(entry);
    if (entry === 'new') {
      setTitle('');
      setUsername('');
      setPassword('');
      setUrl('');
      setNotes('');
    } else {
      setTitle(entry.title);
      setUsername(entry.username);
      setPassword(entry.password);
      setUrl(entry.url ?? '');
      setNotes(entry.notes ?? '');
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !password) return;
    if (editing === 'new') {
      await onAdd({ title: title.trim(), username: username.trim(), password, url: url.trim(), notes: notes.trim() });
    } else if (editing) {
      await onUpdate(editing.id, {
        title: title.trim(),
        username: username.trim(),
        password,
        url: url.trim(),
        notes: notes.trim(),
      });
    }
    setEditing(null);
  };

  const handleCopy = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    window.setTimeout(() => setCopiedKey(null), 1500);
  };

  const toggleReveal = (id: string) => {
    setRevealedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleCsvSelected = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file || !onImportCsv) return;
    try {
      const text = await file.text();
      const parsed = parseBrowserPasswordsCsv(text);
      if (parsed.length === 0) {
        setImportStatus('File CSV không có mật khẩu hợp lệ nào.');
        return;
      }
      const added = await onImportCsv(parsed);
      const skipped = parsed.length - added;
      setImportStatus(
        skipped > 0
          ? `Đã nhập ${added} mật khẩu (bỏ qua ${skipped} mục trùng).`
          : `Đã nhập ${added} mật khẩu vào Kho bảo mật.`,
      );
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Không thể đọc file CSV.');
    }
  };

  const filtered = passwords.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      p.username.toLowerCase().includes(q) ||
      (p.url ?? '').toLowerCase().includes(q)
    );
  });

  return (
    <div className="flex-1 flex flex-col min-w-0 h-full bg-[var(--mc-bg)]">
      {/* Minimal header */}
      <header className="h-12 px-3 flex items-center justify-between border-b border-[var(--mc-border)] bg-[var(--mc-surface)] shrink-0">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Mở menu"
            className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] md:hidden"
          >
            <Menu className="w-4 h-4" />
          </button>
          <KeyRound className="w-4 h-4 text-[var(--mc-accent)]" />
          <h1 className="text-sm font-semibold">Kho Mật Khẩu</h1>
        </div>

        {isUnlocked && (
          <div className="flex items-center gap-1.5">
            {onImportCsv && (
              <>
                <input
                  ref={csvInputRef}
                  type="file"
                  accept=".csv,text/csv"
                  className="hidden"
                  onChange={(e) => void handleCsvSelected(e)}
                />
                <button
                  type="button"
                  onClick={() => csvInputRef.current?.click()}
                  title="Nhập file CSV xuất từ Chrome/Edge/Firefox/Safari"
                  className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] hover:bg-[var(--mc-surface-hover)] text-[var(--mc-text)] text-xs font-medium"
                >
                  <Upload className="w-3.5 h-3.5" />
                  <span>Nhập CSV</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => openEditor('new')}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[var(--mc-accent)] hover:bg-[var(--mc-accent-hover)] text-white text-xs font-medium"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Thêm</span>
            </button>
            <button
              type="button"
              onClick={onLock}
              title="Khóa ngay"
              aria-label="Khóa ngay"
              className="p-1.5 rounded-lg text-[var(--mc-text-muted)] hover:text-amber-400 hover:bg-[var(--mc-surface-hover)]"
            >
              <Lock className="w-4 h-4" />
            </button>
          </div>
        )}
      </header>

      {!isUnlocked ? (
        <VaultUnlockGate
          hasVaultOnDrive={hasVaultOnDrive}
          loading={loading}
          error={error}
          onSetup={onSetup}
          onUnlock={onUnlock}
        />
      ) : (
        <div className="flex-1 overflow-y-auto p-3 md:p-4 max-w-3xl w-full mx-auto space-y-3">
          {/* Compact search */}
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mc-text-muted)]" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Tìm dịch vụ, tài khoản, URL..."
              className="w-full pl-9 pr-3 py-2 text-sm rounded-lg bg-[var(--mc-surface)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
            />
          </div>

          {importStatus && (
            <div className="px-3 py-2 rounded-lg bg-[var(--mc-surface)] border border-[var(--mc-border)] flex items-center justify-between text-xs text-[var(--mc-text)]">
              <span>{importStatus}</span>
              <button
                type="button"
                onClick={() => setImportStatus(null)}
                className="text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] ml-2"
              >
                Đóng
              </button>
            </div>
          )}

          {/* Add/Edit inline modal */}
          {editing && (
            <form
              onSubmit={handleSave}
              className="rounded-xl border border-[var(--mc-border)] bg-[var(--mc-surface)] p-4 space-y-3"
            >
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-medium">
                  {editing === 'new' ? 'Thêm mật khẩu mới' : 'Chỉnh sửa mật khẩu'}
                </h3>
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="text-xs text-[var(--mc-text-muted)] hover:text-[var(--mc-text)]"
                >
                  Đóng
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Tên dịch vụ (vd: GitHub, Gmail)*"
                  required
                  className="px-3 py-2 text-xs rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
                />
                <input
                  type="text"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  placeholder="Email / Username"
                  className="px-3 py-2 text-xs rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
                />
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mật khẩu*"
                    required
                    className="flex-1 px-3 py-2 text-xs font-mono rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
                  />
                  <button
                    type="button"
                    title="Tạo mật khẩu ngẫu nhiên mạnh"
                    onClick={() =>
                      setPassword(
                        generatePassword({
                          length: 20,
                          uppercase: true,
                          lowercase: true,
                          numbers: true,
                          symbols: true,
                        }),
                      )
                    }
                    className="px-2.5 py-2 rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-accent)] hover:bg-[var(--mc-surface-hover)]"
                  >
                    <Dices className="w-4 h-4" />
                  </button>
                </div>
                <input
                  type="url"
                  value={url}
                  onChange={(e) => setUrl(e.target.value)}
                  placeholder="URL (https://...)"
                  className="px-3 py-2 text-xs rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
                />
              </div>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder="Ghi chú (tùy chọn)..."
                rows={2}
                className="w-full px-3 py-2 text-xs rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditing(null)}
                  className="px-3 py-1.5 text-xs text-[var(--mc-text-muted)] hover:text-[var(--mc-text)]"
                >
                  Hủy
                </button>
                <button
                  type="submit"
                  className="px-3.5 py-1.5 rounded-lg bg-[var(--mc-accent)] hover:bg-[var(--mc-accent-hover)] text-white text-xs font-medium"
                >
                  Lưu (Mã hóa lên Drive)
                </button>
              </div>
            </form>
          )}

          {/* List */}
          {filtered.length === 0 ? (
            <p className="text-center text-xs text-[var(--mc-text-muted)] py-12">
              {passwords.length === 0 ? 'Chưa có mật khẩu nào. Bấm "Thêm" để lưu.' : 'Không tìm thấy kết quả.'}
            </p>
          ) : (
            <div className="space-y-2">
              {filtered.map((item) => {
                const revealed = revealedIds.has(item.id);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-[var(--mc-border)] bg-[var(--mc-surface)] p-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <span className="text-sm font-medium truncate">{item.title}</span>
                        {item.url && (
                          <a
                            href={item.url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-[11px] text-[var(--mc-accent)] hover:underline truncate max-w-[180px]"
                          >
                            {item.url.replace(/^https?:\/\//, '')}
                          </a>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1 text-xs text-[var(--mc-text-muted)]">
                        {item.username && (
                          <button
                            type="button"
                            onClick={() => void handleCopy(item.username, `u-${item.id}`)}
                            className="inline-flex items-center gap-1 hover:text-[var(--mc-text)]"
                            title="Copy username"
                          >
                            <span>{item.username}</span>
                            {copiedKey === `u-${item.id}` ? (
                              <Check className="w-3 h-3 text-emerald-400" />
                            ) : (
                              <Copy className="w-3 h-3 opacity-60" />
                            )}
                          </button>
                        )}
                        <span className="font-mono text-[11px]">
                          {revealed ? item.password : '••••••••••••'}
                        </span>
                      </div>
                      {item.notes && (
                        <p className="text-[11px] text-[var(--mc-text-muted)] mt-1 whitespace-pre-wrap">
                          {item.notes}
                        </p>
                      )}
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => toggleReveal(item.id)}
                        title={revealed ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                        className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]"
                      >
                        {revealed ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleCopy(item.password, `p-${item.id}`)}
                        title="Copy mật khẩu"
                        className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]"
                      >
                        {copiedKey === `p-${item.id}` ? (
                          <Check className="w-4 h-4 text-emerald-400" />
                        ) : (
                          <Copy className="w-4 h-4" />
                        )}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditor(item)}
                        title="Sửa"
                        className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]"
                      >
                        <Edit2 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void onDelete(item.id)}
                        title="Xóa"
                        className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-red-400 hover:bg-[var(--mc-surface-hover)]"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
