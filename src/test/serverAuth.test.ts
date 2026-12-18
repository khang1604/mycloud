import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  constantTimeEqual,
  COOKIE_REFRESH,
  openCookiePayload,
  sealCookiePayload,
} from '../../api/_authUtils';
import { DELETE as deleteSession, GET as getSession } from '../../api/auth/session';

describe('serverAuth & encrypted cookie session', () => {
  beforeEach(() => {
    vi.stubEnv('VITE_GOOGLE_CLIENT_ID', 'test-client-id.apps.googleusercontent.com');
    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'test-client-secret-value');
    vi.stubEnv('AUTH_COOKIE_SECRET', '');
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('seals and opens encrypted cookie payload and rejects tampering or wrong secret', async () => {
    const sealed = await sealCookiePayload({ refreshToken: '1//refresh-xyz' }, 'secret-1');
    expect(sealed).not.toContain('refresh-xyz');

    const opened = await openCookiePayload<{ refreshToken: string }>(sealed, 'secret-1');
    expect(opened).toEqual({ refreshToken: '1//refresh-xyz' });

    const wrongSecret = await openCookiePayload<{ refreshToken: string }>(sealed, 'secret-2');
    expect(wrongSecret).toBeNull();

    const tampered = `${sealed.slice(0, -2)}aa`;
    expect(await openCookiePayload(tampered, 'secret-1')).toBeNull();
  });

  it('compares strings in constant time', () => {
    expect(constantTimeEqual('abc-123', 'abc-123')).toBe(true);
    expect(constantTimeEqual('abc-123', 'abc-124')).toBe(false);
    expect(constantTimeEqual('short', 'longer-string')).toBe(false);
  });

  it('GET /api/auth/session returns serverAuthEnabled=false when GOOGLE_CLIENT_SECRET is missing', async () => {
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '');
    const res = await getSession(new Request('https://mycloud.is-a.dev/api/auth/session'));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ serverAuthEnabled: false, authenticated: false });
  });

  it('GET /api/auth/session refreshes access token from encrypted HttpOnly cookie', async () => {
    const sealed = await sealCookiePayload(
      { refreshToken: '1//valid-refresh' },
      'test-client-secret-value',
    );
    const fetchMock = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          access_token: 'ya29.fresh-access-token',
          expires_in: 3600,
        }),
        { status: 200 },
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    const req = new Request('https://mycloud.is-a.dev/api/auth/session', {
      headers: {
        cookie: `${COOKIE_REFRESH}=${encodeURIComponent(sealed)}`,
      },
    });
    const res = await getSession(req);
    expect(res.status).toBe(200);
    const data = (await res.json()) as {
      serverAuthEnabled: boolean;
      authenticated: boolean;
      accessToken: string;
      expiresAt: number;
    };
    expect(data.serverAuthEnabled).toBe(true);
    expect(data.authenticated).toBe(true);
    expect(data.accessToken).toBe('ya29.fresh-access-token');
    expect(data.expiresAt).toBeGreaterThan(Date.now());
  });

  it('GET /api/auth/session clears mc_rt cookie on invalid_grant', async () => {
    const sealed = await sealCookiePayload(
      { refreshToken: '1//revoked-refresh' },
      'test-client-secret-value',
    );
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(
        new Response(JSON.stringify({ error: 'invalid_grant' }), { status: 400 }),
      ),
    );

    const req = new Request('https://mycloud.is-a.dev/api/auth/session', {
      headers: {
        cookie: `${COOKIE_REFRESH}=${encodeURIComponent(sealed)}`,
      },
    });
    const res = await getSession(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ serverAuthEnabled: true, authenticated: false });
    expect(res.headers.get('set-cookie')).toContain(`${COOKIE_REFRESH}=;`);
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
  });

  it('DELETE /api/auth/session revokes token and clears cookies', async () => {
    const sealed = await sealCookiePayload(
      { refreshToken: '1//bye-refresh' },
      'test-client-secret-value',
    );
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const req = new Request('https://mycloud.is-a.dev/api/auth/session', {
      method: 'DELETE',
      headers: {
        cookie: `${COOKIE_REFRESH}=${encodeURIComponent(sealed)}`,
      },
    });
    const res = await deleteSession(req);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(String(fetchMock.mock.calls[0][0])).toContain('https://oauth2.googleapis.com/revoke');
    expect(res.headers.get('set-cookie')).toContain('Max-Age=0');
  });
});
