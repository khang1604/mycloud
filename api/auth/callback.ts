import {
  buildCookie,
  constantTimeEqual,
  COOKIE_REFRESH,
  COOKIE_STATE,
  getOAuthConfig,
  getRequestOrigin,
  isSecureOrigin,
  parseCookies,
  redirectNoStore,
  REFRESH_MAX_AGE_SEC,
  sealCookiePayload,
} from '../_authUtils.js';

interface TokenExchangeResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
  error?: string;
}

export async function GET(request: Request): Promise<Response> {
  const cfg = getOAuthConfig();
  const origin = getRequestOrigin(request);
  const secure = isSecureOrigin(origin);
  const clearStateCookie = buildCookie(COOKIE_STATE, '', { maxAge: 0, secure });

  if (!cfg.enabled) {
    return redirectNoStore(`${origin}/?auth_error=server_auth_disabled`, [clearStateCookie]);
  }

  const reqUrl = new URL(request.url);
  const oauthError = reqUrl.searchParams.get('error');
  const code = reqUrl.searchParams.get('code');
  const state = reqUrl.searchParams.get('state');
  const cookies = parseCookies(request.headers.get('cookie'));
  const expectedState = cookies[COOKIE_STATE] ?? '';

  if (oauthError || !code || !state || !expectedState || !constantTimeEqual(state, expectedState)) {
    return redirectNoStore(`${origin}/?auth_error=oauth_failed`, [clearStateCookie]);
  }

  try {
    const body = new URLSearchParams({
      code,
      client_id: cfg.clientId,
      client_secret: cfg.clientSecret,
      redirect_uri: `${origin}/api/auth/callback`,
      grant_type: 'authorization_code',
    });

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: body.toString(),
      signal: AbortSignal.timeout(10_000),
    });

    if (!tokenRes.ok) {
      return redirectNoStore(`${origin}/?auth_error=oauth_failed`, [clearStateCookie]);
    }

    const tokenData = (await tokenRes.json()) as TokenExchangeResponse;
    if (!tokenData.refresh_token) {
      return redirectNoStore(`${origin}/?auth_error=no_refresh_token`, [clearStateCookie]);
    }

    const sealed = await sealCookiePayload(
      { refreshToken: tokenData.refresh_token },
      cfg.cookieSecret,
    );
    const refreshCookie = buildCookie(COOKIE_REFRESH, sealed, {
      maxAge: REFRESH_MAX_AGE_SEC,
      secure,
    });

    return redirectNoStore(`${origin}/`, [clearStateCookie, refreshCookie]);
  } catch {
    return redirectNoStore(`${origin}/?auth_error=oauth_failed`, [clearStateCookie]);
  }
}
