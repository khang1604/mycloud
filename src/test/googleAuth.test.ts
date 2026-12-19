import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearStoredAuth,
  clearStoredTokensOnly,
  fetchServerSession,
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

describe('fetchServerSession', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('returns authenticated session with transientError=false on 200 JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            serverAuthEnabled: true,
            authenticated: true,
            accessToken: 'ya29.test',
            expiresAt: 9999999999999,
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const res = await fetchServerSession();
    expect(res).toEqual({
      serverAuthEnabled: true,
      authenticated: true,
      accessToken: 'ya29.test',
      expiresAt: 9999999999999,
      transientError: false,
    });
  });

  it('flags transientError=true on 502 JSON or network failure', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            serverAuthEnabled: true,
            authenticated: false,
            transientError: true,
          }),
          { status: 502, headers: { 'Content-Type': 'application/json' } },
        ),
      ),
    );

    const srv502 = await fetchServerSession();
    expect(srv502.transientError).toBe(true);
    expect(srv502.serverAuthEnabled).toBe(true);

    vi.stubGlobal('fetch', vi.fn().mockRejectedValueOnce(new Error('network down')));
    const srvNet = await fetchServerSession();
    expect(srvNet).toEqual({
      serverAuthEnabled: false,
      authenticated: false,
      transientError: true,
    });
  });

  it('returns non-transient false when local dev serves 200 HTML instead of JSON', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response('<html></html>', {
          status: 200,
          headers: { 'Content-Type': 'text/html' },
        }),
      ),
    );

    const res = await fetchServerSession();
    expect(res).toEqual({
      serverAuthEnabled: false,
      authenticated: false,
      transientError: false,
    });
  });
});
