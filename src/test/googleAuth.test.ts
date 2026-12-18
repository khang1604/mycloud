import { beforeEach, describe, expect, it } from 'vitest';
import {
  clearStoredAuth,
  clearStoredTokensOnly,
  getRememberMe,
  getSavedLoginHint,
  loadStoredToken,
  saveLoginHint,
  saveTokenStorage,
} from '../services/googleAuth';

describe('googleAuth token storage', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('persists token across sessionStorage clear when rememberMe=true and guestMode=false', () => {
    const token = { accessToken: 'tok-1', expiresAt: Date.now() + 3600_000 };
    saveTokenStorage(token, { guestMode: false, rememberMe: true });

    expect(getRememberMe()).toBe(true);
    expect(loadStoredToken()).toEqual({ ...token, fromPersistent: false });

    sessionStorage.clear();
    expect(loadStoredToken()).toEqual({ ...token, fromPersistent: true });
  });

  it('stores token only in sessionStorage when rememberMe=false and guestMode=false', () => {
    const token = { accessToken: 'tok-2', expiresAt: Date.now() + 3600_000 };
    saveTokenStorage(token, { guestMode: false, rememberMe: false });

    expect(getRememberMe()).toBe(false);
    expect(loadStoredToken()).toEqual({ ...token, fromPersistent: false });

    sessionStorage.clear();
    expect(loadStoredToken()).toBeNull();
  });

  it('writes nothing and clears prior tokens when guestMode=true', () => {
    const prior = { accessToken: 'tok-old', expiresAt: Date.now() + 3600_000 };
    saveTokenStorage(prior, { guestMode: false, rememberMe: true });
    expect(getRememberMe()).toBe(true);

    saveTokenStorage(
      { accessToken: 'tok-guest', expiresAt: Date.now() + 3600_000 },
      { guestMode: true, rememberMe: true },
    );

    expect(getRememberMe()).toBe(false);
    expect(loadStoredToken()).toBeNull();
  });

  it('clears all auth storage keys on clearStoredAuth', () => {
    saveTokenStorage(
      { accessToken: 'tok-clear', expiresAt: Date.now() + 3600_000 },
      { guestMode: false, rememberMe: true },
    );
    clearStoredAuth();
    expect(getRememberMe()).toBe(false);
    expect(loadStoredToken()).toBeNull();
  });

  it('removes tokens on clearStoredTokensOnly while keeping rememberMe and loginHint', () => {
    saveTokenStorage(
      { accessToken: 'tok-exp', expiresAt: Date.now() + 3600_000 },
      { guestMode: false, rememberMe: true },
    );
    saveLoginHint('user@gmail.com', false);

    clearStoredTokensOnly();

    expect(loadStoredToken()).toBeNull();
    expect(getRememberMe()).toBe(true);
    expect(getSavedLoginHint()).toBe('user@gmail.com');
  });
});
