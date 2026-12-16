import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyUiPrefs,
  DEFAULT_UI_PREFS,
  loadUiPrefs,
  sanitizeUiPrefs,
  saveUiPrefs,
  toSyncedUiPrefs,
} from '../services/uiTheme';

describe('uiTheme', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns default prefs when storage is empty', () => {
    expect(loadUiPrefs()).toEqual(DEFAULT_UI_PREFS);
  });

  it('persists and loads custom UI preferences scoped per Google account email', () => {
    const custom = {
      preset: 'oled-black' as const,
      accent: '#10b981',
      fontScale: 'compact' as const,
      wallpaper: 'custom' as const,
      customWallpaper: 'data:image/jpeg;base64,abc123',
      customWallpaperFileId: 'drive-wallpaper-123',
      wallpaperDim: 0.65,
    };
    saveUiPrefs(custom, 'a@gmail.com');
    expect(loadUiPrefs('A@gmail.com')).toEqual(custom);
    expect(loadUiPrefs('b@gmail.com')).toEqual(DEFAULT_UI_PREFS);
    expect(loadUiPrefs(undefined)).toEqual(DEFAULT_UI_PREFS);
  });

  it('strips local data URL in toSyncedUiPrefs and sanitizes invalid remote data', () => {
    const synced = toSyncedUiPrefs({
      preset: 'midnight-emerald',
      accent: '#f43f5e',
      fontScale: 'large',
      wallpaper: 'custom',
      customWallpaper: 'data:image/jpeg;base64,huge-blob',
      customWallpaperFileId: 'file-999',
      wallpaperDim: 0.4,
    });
    expect(synced).toEqual({
      preset: 'midnight-emerald',
      accent: '#f43f5e',
      fontScale: 'large',
      wallpaper: 'custom',
      customWallpaperFileId: 'file-999',
      wallpaperDim: 0.4,
    });
    expect('customWallpaper' in synced).toBe(false);

    const sanitized = sanitizeUiPrefs({
      preset: 'unknown' as never,
      accent: 'not-hex',
      wallpaperDim: 99,
      customWallpaperFileId: '  drive-id-1  ',
    });
    expect(sanitized.preset).toBe(DEFAULT_UI_PREFS.preset);
    expect(sanitized.accent).toBe(DEFAULT_UI_PREFS.accent);
    expect(sanitized.wallpaperDim).toBe(DEFAULT_UI_PREFS.wallpaperDim);
    expect(sanitized.customWallpaperFileId).toBe('drive-id-1');
  });

  it('applies CSS variables, dark class, and font scale to documentElement', () => {
    applyUiPrefs({
      preset: 'clean-light',
      accent: '#6366f1',
      fontScale: 'large',
      wallpaper: 'grid',
    });
    expect(document.documentElement.classList.contains('dark')).toBe(false);
    expect(document.documentElement.style.getPropertyValue('--mc-accent')).toBe('#6366f1');
    expect(document.documentElement.style.fontSize).toBe('15.5px');
  });
});
