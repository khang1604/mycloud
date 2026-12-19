import {
  buildCookie,
  COOKIE_REFRESH,
  COOKIE_STATE,
  getOAuthConfig,
  getRequestOrigin,
  isSecureOrigin,
  jsonNoStore,
  openCookiePayload,
  parseCookies,
  REFRESH_MAX_AGE_SEC,
  sealCookiePayload,
} from '../_authUtils.js';

interface RefreshCookiePayload {
  refreshToken?: string;
}

interface GoogleRefreshResponse {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  error?: string;
}

export async function GET(request: Request): Promise<Response> {
  const cfg = getOAuthConfig();
  if (!cfg.enabled) {
    return jsonNoStore({ serverAuthEnabled: false, authenticated: false });
  }

  const origin = getRequestOrigin(request);
  const secure = isSecureOrigin(origin);
  const cookies = parseCookies(request.headers.get('cookie'));
  const sealedRefresh = cookies[COOKIE_REFRESH];
  if (!sealedRefresh) {
    return jsonNoStore({ serverAuthEnabled: true, authenticated: false });
  }

  const payload = await openCookiePayload<RefreshCookiePayload>(sealedRefresh, cfg.cookieSecret);
  if (!payload?.refreshToken) {
    const clearCookie = buildCookie(COOKIE_REFRESH, '', { maxAge: 0, secure });
    return jsonNoStore({ serverAuthEnabled: true, authenticated: false }, 200, [clearCookie]);
  }

  try {
    const body = new URLSearchParams({
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      refresh_token: payload.refreshToken,
      grant_type: 'refresh_token',
    });

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (tokenRes.status === 400 || tokenRes.status === 401) {
      const clearCookie = buildCookie(COOKIE_REFRESH, '', { maxAge: 0, secure });
      return jsonNoStore({ serverAuthEnabled: true, authenticated: false }, 200, [clearCookie]);
    }

    if (!tokenRes.ok) {
      return jsonNoStore(
        { serverAuthEnabled: true, authenticated: false, transientError: true },
        502,
      );
    }

    const tokenData = (await tokenRes.json()) as GoogleRefreshResponse;
    if (!tokenData.access_token) {
      return jsonNoStore(
        { serverAuthEnabled: true, authenticated: false, transientError: true },
        502,
      );
    }

    const expiresInSec = Math.max(120, Number(tokenData.expires_in ?? 3600));
    const expiresAt = Date.now() + (expiresInSec - 60) * 1000;
    const setCookies: string[] = [];

    if (tokenData.refresh_token && tokenData.refresh_token !== payload.refreshToken) {
      const rotated = await sealCookiePayload(
        { refreshToken: tokenData.refresh_token },
        cfg.cookieSecret,
      );
      setCookies.push(buildCookie(COOKIE_REFRESH, rotated, { maxAge: REFRESH_MAX_AGE_SEC, secure }));
    }

    return jsonNoStore(
      {
        serverAuthEnabled: true,
        authenticated: true,
        accessToken: tokenData.access_token,
        expiresAt,
      },
      200,
      setCookies,
    );
  } catch {
    return jsonNoStore(
      { serverAuthEnabled: true, authenticated: false, transientError: true },
      502,
    );
  }
}

export async function DELETE(request: Request): Promise<Response> {
  const cfg = getOAuthConfig();
  const origin = getRequestOrigin(request);
  const secure = isSecureOrigin(origin);
  const cookies = parseCookies(request.headers.get('cookie'));
  const sealedRefresh = cookies[COOKIE_REFRESH];

  if (cfg.enabled && sealedRefresh) {
    const payload = await openCookiePayload<RefreshCookiePayload>(sealedRefresh, cfg.cookieSecret);
    if (payload?.refreshToken) {
      try {
        await fetch(
          `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(payload.refreshToken)}`,
          { method: 'POST', signal: AbortSignal.timeout(5_000) },
        );
      } catch {
        // Best-effort revocation
      }
    }
  }

  return jsonNoStore({ ok: true }, 200, [
    buildCookie(COOKIE_REFRESH, '', { maxAge: 0, secure }),
    buildCookie(COOKIE_STATE, '', { maxAge: 0, secure }),
  ]);
}
