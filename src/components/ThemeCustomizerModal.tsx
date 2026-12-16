import { useRef } from 'react';
import { ImagePlus, RefreshCw, RotateCcw, Trash2, X } from 'lucide-react';
import {
  ACCENT_COLORS,
  compressWallpaperToBlob,
  DEFAULT_UI_PREFS,
  THEME_PRESETS,
  type ChatWallpaper,
  type FontScale,
  type UiPreferences,
} from '../services/uiTheme';

interface ThemeCustomizerModalProps {
  prefs: UiPreferences;
  syncNote?: string;
  onManualSync?: () => void;
  onChange: (next: UiPreferences, wallpaperBlob?: Blob) => void;
  onClose: () => void;
}

const FONT_OPTIONS: Array<{ id: FontScale; label: string }> = [
  { id: 'compact', label: 'Gọn' },
  { id: 'normal', label: 'Vừa' },
  { id: 'large', label: 'Lớn' },
];

const WALLPAPER_OPTIONS: Array<{ id: ChatWallpaper; label: string }> = [
  { id: 'none', label: 'Trơn' },
  { id: 'dots', label: 'Chấm' },
  { id: 'grid', label: 'Lưới' },
  { id: 'custom', label: 'Ảnh' },
];

export function ThemeCustomizerModal({
  prefs,
  syncNote,
  onManualSync,
  onChange,
  onClose,
}: ThemeCustomizerModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleWallpaperUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const { blob, dataUrl } = await compressWallpaperToBlob(file);
    onChange(
      {
        ...prefs,
        wallpaper: 'custom',
        customWallpaper: dataUrl,
        wallpaperDim: prefs.wallpaperDim ?? 0.55,
      },
      blob,
    );
  };
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-sm rounded-xl border border-[var(--mc-border)] bg-[var(--mc-surface)] p-4 space-y-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Tùy chỉnh giao diện</h2>
          <div className="flex items-center gap-1">
            {onManualSync && (
              <button
                type="button"
                onClick={onManualSync}
                title="Đồng bộ ngay"
                aria-label="Đồng bộ ngay"
                className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-accent)] hover:bg-[var(--mc-surface-hover)]"
              >
                <RefreshCw className="w-3.5 h-3.5" />
              </button>
            )}
            <button
              type="button"
              onClick={() => onChange(DEFAULT_UI_PREFS)}
              title="Đặt lại mặc định"
              aria-label="Đặt lại mặc định"
              className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]"
            >
              <RotateCcw className="w-3.5 h-3.5" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-[var(--mc-text)] hover:bg-[var(--mc-surface-hover)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Theme Presets */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-[var(--mc-text-muted)]">Chủ đề</p>
          <div className="grid grid-cols-2 gap-1.5">
            {THEME_PRESETS.map((preset) => {
              const active = prefs.preset === preset.id;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChange({ ...prefs, preset: preset.id })}
                  className={`flex items-center gap-2 px-2.5 py-2 rounded-lg border text-xs transition-colors ${
                    active
                      ? 'border-[var(--mc-accent)] bg-[var(--mc-accent)]/15 font-medium'
                      : 'border-[var(--mc-border)] bg-[var(--mc-bg)]/50 hover:bg-[var(--mc-surface-hover)]'
                  }`}
                >
                  <span
                    className="w-3.5 h-3.5 rounded-full border border-white/20 shrink-0"
                    style={{ backgroundColor: preset.vars.bg }}
                  />
                  <span className="truncate">{preset.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Accent Color */}
        <div className="space-y-1.5">
          <p className="text-[11px] font-medium text-[var(--mc-text-muted)]">Màu nhấn</p>
          <div className="flex items-center gap-2">
            {ACCENT_COLORS.map((c) => {
              const active = prefs.accent.toLowerCase() === c.value.toLowerCase();
              return (
                <button
                  key={c.value}
                  type="button"
                  title={c.label}
                  aria-label={c.label}
                  onClick={() => onChange({ ...prefs, accent: c.value })}
                  className={`w-6 h-6 rounded-full transition-transform ${
                    active ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-[var(--mc-surface)]' : ''
                  }`}
                  style={{ backgroundColor: c.value }}
                />
              );
            })}
          </div>
        </div>

        {/* Font Scale & Wallpaper */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[var(--mc-text-muted)]">Cỡ chữ</p>
            <div className="flex rounded-lg bg-[var(--mc-bg)] p-0.5 border border-[var(--mc-border)]">
              {FONT_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChange({ ...prefs, fontScale: opt.id })}
                  className={`flex-1 py-1 rounded-md text-[11px] transition-colors ${
                    prefs.fontScale === opt.id
                      ? 'bg-[var(--mc-accent)] text-white font-medium'
                      : 'text-[var(--mc-text-muted)] hover:text-[var(--mc-text)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-1.5">
            <p className="text-[11px] font-medium text-[var(--mc-text-muted)]">Nền chat</p>
            <div className="flex rounded-lg bg-[var(--mc-bg)] p-0.5 border border-[var(--mc-border)]">
              {WALLPAPER_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    if (opt.id === 'custom' && !prefs.customWallpaper) {
                      fileInputRef.current?.click();
                    } else {
                      onChange({ ...prefs, wallpaper: opt.id });
                    }
                  }}
                  className={`flex-1 py-1 rounded-md text-[11px] transition-colors ${
                    prefs.wallpaper === opt.id
                      ? 'bg-[var(--mc-accent)] text-white font-medium'
                      : 'text-[var(--mc-text-muted)] hover:text-[var(--mc-text)]'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Custom Wallpaper Upload & Dim Slider */}
        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(e) => void handleWallpaperUpload(e)}
        />
        <div className="flex items-center justify-between gap-2 pt-1">
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg bg-[var(--mc-bg)] border border-[var(--mc-border)] hover:bg-[var(--mc-surface-hover)] text-xs"
          >
            <ImagePlus className="w-3.5 h-3.5 text-[var(--mc-accent)]" />
            <span>{prefs.customWallpaper ? 'Đổi ảnh nền' : 'Tải ảnh nền...'}</span>
          </button>

          {prefs.customWallpaper && (
            <div className="flex items-center gap-2 flex-1 justify-end">
              <input
                type="range"
                min={0}
                max={0.85}
                step={0.05}
                value={prefs.wallpaperDim ?? 0.55}
                onChange={(e) =>
                  onChange({
                    ...prefs,
                    wallpaper: 'custom',
                    wallpaperDim: Number(e.target.value),
                  })
                }
                title="Độ tối lớp phủ nền"
                aria-label="Độ tối lớp phủ nền"
                className="w-24 accent-[var(--mc-accent)]"
              />
              <button
                type="button"
                onClick={() =>
                  onChange({
                    ...prefs,
                    wallpaper: prefs.wallpaper === 'custom' ? 'none' : prefs.wallpaper,
                    customWallpaper: undefined,
                    customWallpaperFileId: undefined,
                  })
                }
                title="Xóa ảnh nền"
                aria-label="Xóa ảnh nền"
                className="p-1.5 rounded-md text-[var(--mc-text-muted)] hover:text-red-400 hover:bg-[var(--mc-surface-hover)]"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {syncNote && (
          <p className="text-[11px] text-[var(--mc-text-muted)] border-t border-[var(--mc-border)] pt-2">
            {syncNote}
          </p>
        )}
      </div>
    </div>
  );
}
