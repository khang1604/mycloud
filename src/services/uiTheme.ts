export type ThemePresetId = 'telegram-dark' | 'oled-black' | 'midnight-emerald' | 'clean-light';
export type FontScale = 'compact' | 'normal' | 'large';
export type ChatWallpaper = 'none' | 'dots' | 'grid' | 'custom';

export interface UiPreferences {
  preset: ThemePresetId;
  accent: string;
  fontScale: FontScale;
  wallpaper: ChatWallpaper;
  customWallpaper?: string;
  customWallpaperFileId?: string;
  wallpaperDim?: number;
}

export type SyncedUiPreferences = Omit<UiPreferences, 'customWallpaper'>;

export const DEFAULT_UI_PREFS: UiPreferences = {
  preset: 'telegram-dark',
  accent: '#5288c1',
  fontScale: 'normal',
  wallpaper: 'none',
  customWallpaper: undefined,
  customWallpaperFileId: undefined,
  wallpaperDim: 0.55,
};

export interface ThemePreset {
  id: ThemePresetId;
  label: string;
  isDark: boolean;
  vars: {
    bg: string;
    surface: string;
    surfaceHover: string;
    bubble: string;
    bubbleOwn: string;
    text: string;
    textMuted: string;
    border: string;
  };
}

export const THEME_PRESETS: ThemePreset[] = [
  {
    id: 'telegram-dark',
    label: 'Telegram Dark',
    isDark: true,
    vars: {
      bg: '#0e1621',
      surface: '#17212b',
      surfaceHover: '#202b36',
      bubble: '#182533',
      bubbleOwn: '#2b5278',
      text: '#f5f5f5',
      textMuted: '#8b9bb4',
      border: '#232e3c',
    },
  },
  {
    id: 'oled-black',
    label: 'OLED Black',
    isDark: true,
    vars: {
      bg: '#000000',
      surface: '#0b0b0e',
      surfaceHover: '#16161c',
      bubble: '#121217',
      bubbleOwn: '#1e293b',
      text: '#f8fafc',
      textMuted: '#94a3b8',
      border: '#1f2937',
    },
  },
  {
    id: 'midnight-emerald',
    label: 'Midnight Slate',
    isDark: true,
    vars: {
      bg: '#0f172a',
      surface: '#1e293b',
      surfaceHover: '#293548',
      bubble: '#1e293b',
      bubbleOwn: '#1e3a5f',
      text: '#f8fafc',
      textMuted: '#94a3b8',
      border: '#334155',
    },
  },
  {
    id: 'clean-light',
    label: 'Clean Light',
    isDark: false,
    vars: {
      bg: '#f1f5f9',
      surface: '#ffffff',
      surfaceHover: '#f8fafc',
      bubble: '#e2e8f0',
      bubbleOwn: '#dbeafe',
      text: '#0f172a',
      textMuted: '#475569',
      border: '#cbd5e1',
    },
  },
];

export const ACCENT_COLORS = [
  { label: 'Telegram Blue', value: '#5288c1' },
  { label: 'Emerald', value: '#10b981' },
  { label: 'Indigo', value: '#6366f1' },
  { label: 'Violet', value: '#8b5cf6' },
  { label: 'Amber', value: '#f59e0b' },
  { label: 'Rose', value: '#f43f5e' },
];

const LEGACY_LS_UI_PREFS = 'mycloud_ui_prefs';

function prefsKey(email: string): string {
  return `${LEGACY_LS_UI_PREFS}:${email.trim().toLowerCase()}`;
}

export function clearLegacyUiPrefs(): void {
  try {
    localStorage.removeItem(LEGACY_LS_UI_PREFS);
  } catch {
    // Ignore storage errors
  }
}

export function toSyncedUiPrefs(prefs: UiPreferences): SyncedUiPreferences {
  return {
    preset: prefs.preset,
    accent: prefs.accent,
    fontScale: prefs.fontScale,
    wallpaper: prefs.wallpaper,
    customWallpaperFileId: prefs.customWallpaperFileId,
    wallpaperDim: prefs.wallpaperDim,
  };
}

export function sanitizeUiPrefs(raw: Partial<UiPreferences> | null | undefined): UiPreferences {
  if (!raw || typeof raw !== 'object') return DEFAULT_UI_PREFS;
  return {
    preset: THEME_PRESETS.some((p) => p.id === raw.preset)
      ? (raw.preset as ThemePresetId)
      : DEFAULT_UI_PREFS.preset,
    accent:
      typeof raw.accent === 'string' && raw.accent.startsWith('#')
        ? raw.accent
        : DEFAULT_UI_PREFS.accent,
    fontScale:
      raw.fontScale === 'compact' || raw.fontScale === 'normal' || raw.fontScale === 'large'
        ? raw.fontScale
        : DEFAULT_UI_PREFS.fontScale,
    wallpaper:
      raw.wallpaper === 'none' ||
      raw.wallpaper === 'dots' ||
      raw.wallpaper === 'grid' ||
      raw.wallpaper === 'custom'
        ? raw.wallpaper
        : DEFAULT_UI_PREFS.wallpaper,
    customWallpaper:
      typeof raw.customWallpaper === 'string' && raw.customWallpaper.startsWith('data:image/')
        ? raw.customWallpaper
        : undefined,
    customWallpaperFileId:
      typeof raw.customWallpaperFileId === 'string' && raw.customWallpaperFileId.trim().length > 0
        ? raw.customWallpaperFileId.trim()
        : undefined,
    wallpaperDim:
      typeof raw.wallpaperDim === 'number' && raw.wallpaperDim >= 0 && raw.wallpaperDim <= 0.9
        ? raw.wallpaperDim
        : DEFAULT_UI_PREFS.wallpaperDim,
  };
}

export function loadUiPrefs(accountEmail?: string): UiPreferences {
  if (!accountEmail?.trim()) return DEFAULT_UI_PREFS;
  try {
    const raw = localStorage.getItem(prefsKey(accountEmail));
    if (!raw) return DEFAULT_UI_PREFS;
    return sanitizeUiPrefs(JSON.parse(raw) as Partial<UiPreferences>);
  } catch {
    return DEFAULT_UI_PREFS;
  }
}

export function saveUiPrefs(prefs: UiPreferences, accountEmail?: string): void {
  if (!accountEmail?.trim()) return;
  try {
    localStorage.setItem(prefsKey(accountEmail), JSON.stringify(prefs));
    localStorage.removeItem(LEGACY_LS_UI_PREFS);
  } catch {
    // Ignore storage errors
  }
}

export function applyUiPrefs(prefs: UiPreferences): void {
  const root = document.documentElement;
  const preset = THEME_PRESETS.find((p) => p.id === prefs.preset) ?? THEME_PRESETS[0];

  root.classList.toggle('dark', preset.isDark);
  root.style.setProperty('--mc-bg', preset.vars.bg);
  root.style.setProperty('--mc-surface', preset.vars.surface);
  root.style.setProperty('--mc-surface-hover', preset.vars.surfaceHover);
  root.style.setProperty('--mc-bubble', preset.vars.bubble);
  root.style.setProperty('--mc-bubble-own', preset.vars.bubbleOwn);
  root.style.setProperty('--mc-text', preset.vars.text);
  root.style.setProperty('--mc-text-muted', preset.vars.textMuted);
  root.style.setProperty('--mc-border', preset.vars.border);
  root.style.setProperty('--mc-accent', prefs.accent);
  root.style.setProperty('--mc-accent-hover', prefs.accent);

  const fontPx = prefs.fontScale === 'compact' ? '13px' : prefs.fontScale === 'large' ? '15.5px' : '14px';
  root.style.fontSize = fontPx;
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Không thể đọc dữ liệu ảnh'));
    reader.readAsDataURL(blob);
  });
}

function dataUrlToBlob(dataUrl: string, fallbackType = 'image/jpeg'): Blob {
  const [header, b64] = dataUrl.split(',');
  const mimeMatch = /data:([^;]+);/.exec(header);
  const mime = mimeMatch?.[1] ?? fallbackType;
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: mime });
}

export async function compressWallpaperToBlob(
  file: File,
): Promise<{ blob: Blob; dataUrl: string }> {
  const originalDataUrl = await blobToDataUrl(file);

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1920;
      const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve({ blob: file, dataUrl: originalDataUrl });
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const compressedUrl = canvas.toDataURL('image/jpeg', 0.82);
      resolve({ blob: dataUrlToBlob(compressedUrl), dataUrl: compressedUrl });
    };
    img.onerror = () => resolve({ blob: file, dataUrl: originalDataUrl });
    img.src = originalDataUrl;
  });
}
