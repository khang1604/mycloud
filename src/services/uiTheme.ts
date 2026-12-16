export type ThemePresetId = 'telegram-dark' | 'oled-black' | 'midnight-emerald' | 'clean-light';
export type FontScale = 'compact' | 'normal' | 'large';
export type ChatWallpaper = 'none' | 'dots' | 'grid' | 'custom';

export interface UiPreferences {
  preset: ThemePresetId;
  accent: string;
  fontScale: FontScale;
  wallpaper: ChatWallpaper;
  customWallpaper?: string;
  wallpaperDim?: number;
}

export const DEFAULT_UI_PREFS: UiPreferences = {
  preset: 'telegram-dark',
  accent: '#5288c1',
  fontScale: 'normal',
  wallpaper: 'none',
  customWallpaper: undefined,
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

const LS_UI_PREFS = 'mycloud_ui_prefs';

export function loadUiPrefs(): UiPreferences {
  try {
    const raw = localStorage.getItem(LS_UI_PREFS);
    if (!raw) return DEFAULT_UI_PREFS;
    const parsed = JSON.parse(raw) as Partial<UiPreferences>;
    return {
      preset: THEME_PRESETS.some((p) => p.id === parsed.preset)
        ? (parsed.preset as ThemePresetId)
        : DEFAULT_UI_PREFS.preset,
      accent: typeof parsed.accent === 'string' && parsed.accent.startsWith('#')
        ? parsed.accent
        : DEFAULT_UI_PREFS.accent,
      fontScale:
        parsed.fontScale === 'compact' || parsed.fontScale === 'normal' || parsed.fontScale === 'large'
          ? parsed.fontScale
          : DEFAULT_UI_PREFS.fontScale,
      wallpaper:
        parsed.wallpaper === 'none' ||
        parsed.wallpaper === 'dots' ||
        parsed.wallpaper === 'grid' ||
        parsed.wallpaper === 'custom'
          ? parsed.wallpaper
          : DEFAULT_UI_PREFS.wallpaper,
      customWallpaper:
        typeof parsed.customWallpaper === 'string' && parsed.customWallpaper.startsWith('data:image/')
          ? parsed.customWallpaper
          : undefined,
      wallpaperDim:
        typeof parsed.wallpaperDim === 'number' && parsed.wallpaperDim >= 0 && parsed.wallpaperDim <= 0.9
          ? parsed.wallpaperDim
          : DEFAULT_UI_PREFS.wallpaperDim,
    };
  } catch {
    return DEFAULT_UI_PREFS;
  }
}

export function saveUiPrefs(prefs: UiPreferences): void {
  try {
    localStorage.setItem(LS_UI_PREFS, JSON.stringify(prefs));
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

export async function compressWallpaperImage(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Không thể đọc file ảnh'));
    reader.readAsDataURL(file);
  });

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
        resolve(dataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      resolve(canvas.toDataURL('image/jpeg', 0.82));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
