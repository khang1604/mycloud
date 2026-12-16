import { useState } from 'react';
import { Cloud, KeyRound, ShieldAlert, Settings2 } from 'lucide-react';

interface AuthScreenProps {
  initialClientId: string;
  savedEmail?: string;
  isLoading: boolean;
  error: string | null;
  onSignIn: (clientId: string, guestMode: boolean, rememberMe: boolean) => Promise<void>;
}

export function AuthScreen({
  initialClientId,
  savedEmail,
  isLoading,
  error,
  onSignIn,
}: AuthScreenProps) {
  const [clientId, setClientId] = useState(initialClientId);
  const [rememberMe, setRememberMe] = useState(true);
  const [guestMode, setGuestMode] = useState(false);
  const [showConfig, setShowConfig] = useState(!initialClientId);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void onSignIn(clientId, guestMode, rememberMe);
  };

  const handleRememberChange = (checked: boolean) => {
    setRememberMe(checked);
    if (checked) setGuestMode(false);
  };

  const handleGuestChange = (checked: boolean) => {
    setGuestMode(checked);
    if (checked) setRememberMe(false);
  };

  const buttonLabel = isLoading
    ? 'Đang kết nối...'
    : savedEmail && !guestMode
      ? `Tiếp tục với ${savedEmail}`
      : 'Đăng nhập với Google';

  return (
    <div className="min-h-full flex items-center justify-center p-4 bg-[var(--mc-bg)]">
      <form
        onSubmit={handleSubmit}
        className="w-full max-w-sm rounded-xl border border-[var(--mc-border)] bg-[var(--mc-surface)] p-6 shadow-xl"
      >
        <div className="flex items-center gap-3 mb-5">
          <div className="w-10 h-10 rounded-lg bg-[var(--mc-accent)]/15 flex items-center justify-center text-[var(--mc-accent)]">
            <Cloud className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-lg font-semibold tracking-tight">MyCloud</h1>
            <p className="text-xs text-[var(--mc-text-muted)]">
              Cloud Chat &amp; Vault trên Google Drive
            </p>
          </div>
        </div>

        {showConfig && (
          <div className="mb-4">
            <label
              htmlFor="google-client-id"
              className="block text-xs font-medium text-[var(--mc-text-muted)] mb-1.5"
            >
              Google OAuth Client ID
            </label>
            <div className="relative">
              <KeyRound className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-[var(--mc-text-muted)]" />
              <input
                id="google-client-id"
                type="text"
                value={clientId}
                onChange={(e) => setClientId(e.target.value)}
                placeholder="xxxx.apps.googleusercontent.com"
                className="w-full pl-9 pr-3 py-2 text-xs rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] text-[var(--mc-text)] focus:outline-none focus:border-[var(--mc-accent)]"
                required
              />
            </div>
          </div>
        )}

        <div className="space-y-2 mb-4">
          <label className="flex items-center gap-2 text-xs text-[var(--mc-text)] select-none cursor-pointer">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => handleRememberChange(e.target.checked)}
              className="rounded accent-[var(--mc-accent)]"
            />
            <span>Duy trì đăng nhập trên thiết bị này</span>
          </label>

          <label className="flex items-center gap-2 text-xs text-[var(--mc-text-muted)] select-none cursor-pointer">
            <input
              type="checkbox"
              checked={guestMode}
              onChange={(e) => handleGuestChange(e.target.checked)}
              className="rounded accent-[var(--mc-accent)]"
            />
            <span>Chế độ máy lạ (không lưu phiên vào trình duyệt)</span>
          </label>
        </div>

        {error && (
          <div className="mb-4 p-2.5 rounded-lg bg-red-500/10 border border-red-500/30 text-red-400 text-xs flex items-start gap-2">
            <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        <button
          type="submit"
          disabled={isLoading}
          className="w-full py-2.5 px-4 rounded-lg bg-[var(--mc-accent)] hover:bg-[var(--mc-accent-hover)] text-white text-sm font-medium transition-colors disabled:opacity-50"
        >
          {buttonLabel}
        </button>

        {!showConfig && (
          <button
            type="button"
            onClick={() => setShowConfig(true)}
            className="mt-3 w-full flex items-center justify-center gap-1.5 text-xs text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] transition-colors"
          >
            <Settings2 className="w-3.5 h-3.5" />
            <span>Đổi Google Client ID</span>
          </button>
        )}
      </form>
    </div>
  );
}
