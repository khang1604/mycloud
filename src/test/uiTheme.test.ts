import { beforeEach, describe, expect, it } from 'vitest';
import {
  applyUiPrefs,
  DEFAULT_UI_PREFS,
  loadUiPrefs,
  saveUiPrefs,
} from '../services/uiTheme';

describe('uiTheme', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('returns default prefs when storage is empty', () => {
    expect(loadUiPrefs()).toEqual(DEFAULT_UI_PREFS);
  });

  it('persists and loads custom UI preferences including custom wallpaper', () => {
    const custom = {
      preset: 'oled-black' as const,
      accent: '#10b981',
      fontScale: 'compact' as const,
      wallpaper: 'custom' as const,
      customWallpaper: 'data:image/jpeg;base64,abc123',
      wallpaperDim: 0.65,
    };
    saveUiPrefs(custom);
    expect(loadUiPrefs()).toEqual(custom);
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
