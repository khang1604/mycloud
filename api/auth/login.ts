import {
  buildCookie,
  COOKIE_STATE,
  DRIVE_OAUTH_SCOPE,
  getOAuthConfig,
  getRequestOrigin,
  isSecureOrigin,
  randomToken,
  redirectNoStore,
} from '../_authUtils.js';

export async function GET(request: Request): Promise<Response> {
  const cfg = getOAuthConfig();
  const origin = getRequestOrigin(request);
  if (!cfg.enabled) {
    return redirectNoStore(`${origin}/?auth_error=server_auth_disabled`);
  }

  const reqUrl = new URL(request.url);
  const selectAccount = reqUrl.searchParams.get('prompt') === 'select_account';
  const state = randomToken(24);
  const secure = isSecureOrigin(origin);

  const authUrl = new URL('https://accounts.google.com/o/oauth2/v2/auth');
  authUrl.searchParams.set('client_id', cfg.clientId);
  authUrl.searchParams.set('redirect_uri', `${origin}/api/auth/callback`);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('scope', DRIVE_OAUTH_SCOPE);
  authUrl.searchParams.set('access_type', 'offline');
  authUrl.searchParams.set('include_granted_scopes', 'true');
  authUrl.searchParams.set('prompt', selectAccount ? 'select_account consent' : 'consent');
  authUrl.searchParams.set('state', state);

  const stateCookie = buildCookie(COOKIE_STATE, state, { maxAge: 600, secure });
  return redirectNoStore(authUrl.toString(), [stateCookie]);
}
