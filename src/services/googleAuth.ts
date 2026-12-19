import type { UserProfile } from '../types/mycloud';

const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile';
const LS_CLIENT_ID = 'mycloud_google_client_id';
const LS_LOGIN_HINT = 'mycloud_login_hint';
const LS_REMEMBER_ME = 'mycloud_remember_me';
const LS_PERSISTED_TOKEN = 'mycloud_persisted_token';
const SS_TOKEN_KEY = 'mycloud_session_token';

export interface StoredToken {
  accessToken: string;
  expiresAt: number;
}

interface TokenResponse {
  access_token: string;
  expires_in: number;
  error?: string;
  error_description?: string;
}

interface TokenClient {
  requestAccessToken: (overrideConfig?: { prompt?: string; login_hint?: string }) => void;
}

declare global {
  interface Window {
    google?: {
      accounts: {
        oauth2: {
          initTokenClient: (config: {
            client_id: string;
            scope: string;
            callback: (response: TokenResponse) => void;
            error_callback?: (error: { type: string; message?: string }) => void;
          }) => TokenClient;
          revoke: (token: string, done?: () => void) => void;
        };
      };
    };
  }
}

export function getSavedClientId(): string {
  const envId = import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined;
  if (envId && envId.trim().length > 0) return envId.trim();
  try {
    return localStorage.getItem(LS_CLIENT_ID) ?? '';
  } catch {
    return '';
  }
}

export function saveClientId(clientId: string, guestMode: boolean): void {
  if (guestMode) return;
  try {
    if (clientId.trim()) {
      localStorage.setItem(LS_CLIENT_ID, clientId.trim());
    } else {
      localStorage.removeItem(LS_CLIENT_ID);
    }
  } catch {
    // Ignore storage quota / private mode errors
  }
}

export function getSavedLoginHint(): string {
  try {
    return localStorage.getItem(LS_LOGIN_HINT) ?? '';
  } catch {
    return '';
  }
}

export function saveLoginHint(email: string, guestMode: boolean): void {
  if (guestMode) return;
  try {
    if (email) {
      localStorage.setItem(LS_LOGIN_HINT, email);
    }
  } catch {
    // Ignore storage errors
  }
}

export function getRememberMe(): boolean {
  try {
    return localStorage.getItem(LS_REMEMBER_ME) === '1';
  } catch {
    return false;
  }
}

export function saveTokenStorage(
  token: StoredToken,
  options: { guestMode: boolean; rememberMe: boolean },
): void {
  if (options.guestMode) {
    try {
      sessionStorage.removeItem(SS_TOKEN_KEY);
      localStorage.removeItem(LS_PERSISTED_TOKEN);
      localStorage.removeItem(LS_REMEMBER_ME);
    } catch {
      // Ignore storage errors
    }
    return;
  }

  const serialized = JSON.stringify(token);
  try {
    sessionStorage.setItem(SS_TOKEN_KEY, serialized);
  } catch {
    // Ignore storage errors
  }

  try {
    if (options.rememberMe) {
      localStorage.setItem(LS_PERSISTED_TOKEN, serialized);
      localStorage.setItem(LS_REMEMBER_ME, '1');
    } else {
      localStorage.removeItem(LS_PERSISTED_TOKEN);
      localStorage.removeItem(LS_REMEMBER_ME);
    }
  } catch {
    // Ignore storage errors
  }
}

function parseStoredToken(raw: string | null): StoredToken | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<StoredToken>;
    if (
      typeof parsed.accessToken === 'string' &&
      parsed.accessToken.length > 0 &&
      typeof parsed.expiresAt === 'number' &&
      Number.isFinite(parsed.expiresAt)
    ) {
      return { accessToken: parsed.accessToken, expiresAt: parsed.expiresAt };
    }
    return null;
  } catch {
    return null;
  }
}

export function loadStoredToken(): (StoredToken & { fromPersistent: boolean }) | null {
  try {
    const sessionToken = parseStoredToken(sessionStorage.getItem(SS_TOKEN_KEY));
    if (sessionToken) {
      return { ...sessionToken, fromPersistent: false };
    }
  } catch {
    // Ignore storage errors
  }

  if (getRememberMe()) {
    try {
      const persisted = parseStoredToken(localStorage.getItem(LS_PERSISTED_TOKEN));
      if (persisted) {
        return { ...persisted, fromPersistent: true };
      }
    } catch {
      // Ignore storage errors
    }
  }

  return null;
}

export function clearStoredTokensOnly(): void {
  try {
    localStorage.removeItem(LS_PERSISTED_TOKEN);
    sessionStorage.removeItem(SS_TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function clearStoredAuth(): void {
  try {
    localStorage.removeItem(LS_LOGIN_HINT);
    localStorage.removeItem(LS_REMEMBER_ME);
    localStorage.removeItem(LS_PERSISTED_TOKEN);
    sessionStorage.removeItem(SS_TOKEN_KEY);
  } catch {
    // Ignore storage errors
  }
}

export function waitForGoogleGsi(timeoutMs = 8000): Promise<void> {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    const start = Date.now();
    const timer = window.setInterval(() => {
      if (window.google?.accounts?.oauth2) {
        window.clearInterval(timer);
        resolve();
      } else if (Date.now() - start > timeoutMs) {
        window.clearInterval(timer);
        reject(new Error('Không thể tải Google Identity Services. Kiểm tra kết nối mạng hoặc trình chặn quảng cáo.'));
      }
    }, 100);
  });
}

export async function requestGoogleToken(options: {
  clientId: string;
  prompt?: '' | 'consent' | 'select_account';
  loginHint?: string;
}): Promise<{ accessToken: string; expiresAt: number }> {
  await waitForGoogleGsi();

  return new Promise((resolve, reject) => {
    const oauth2 = window.google?.accounts?.oauth2;
    if (!oauth2) {
      reject(new Error('Google OAuth2 chưa sẵn sàng'));
      return;
    }

    const client = oauth2.initTokenClient({
      client_id: options.clientId,
      scope: DRIVE_SCOPE,
      callback: (res) => {
        if (res.error || !res.access_token) {
          reject(new Error(res.error_description || res.error || 'Đăng nhập Google thất bại'));
          return;
        }
        resolve({
          accessToken: res.access_token,
          expiresAt: Date.now() + (res.expires_in - 60) * 1000,
        });
      },
      error_callback: (err) => {
        reject(new Error(err.message || `OAuth popup error: ${err.type}`));
      },
    });

    const override: { prompt?: string; login_hint?: string } = {};
    if (options.prompt !== undefined) override.prompt = options.prompt;
    if (options.loginHint) override.login_hint = options.loginHint;
    client.requestAccessToken(override);
  });
}

export async function fetchGoogleUserProfile(accessToken: string): Promise<UserProfile> {
  const res = await fetch('https://www.googleapis.com/oauth2/v3/userinfo', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    throw new Error('Không thể lấy thông tin tài khoản Google');
  }
  const data = (await res.json()) as { email: string; name?: string; picture?: string };
  return {
    email: data.email,
    name: data.name || data.email,
    picture: data.picture,
  };
}

export function revokeGoogleToken(accessToken: string): void {
  try {
    window.google?.accounts?.oauth2?.revoke(accessToken);
  } catch {
    // Best effort
  }
}

export interface ServerSessionResponse {
  serverAuthEnabled: boolean;
  authenticated: boolean;
  accessToken?: string;
  expiresAt?: number;
  transientError?: boolean;
}

export async function fetchServerSession(): Promise<ServerSessionResponse> {
  try {
    const res = await fetch('/api/auth/session', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
    });
    const contentType = res.headers.get('content-type') ?? '';
    if (!contentType.includes('application/json')) {
      return {
        serverAuthEnabled: false,
        authenticated: false,
        transientError: res.status >= 500,
      };
    }
    const data = (await res.json()) as Partial<ServerSessionResponse>;
    return {
      serverAuthEnabled: Boolean(data.serverAuthEnabled),
      authenticated: Boolean(data.authenticated),
      accessToken: typeof data.accessToken === 'string' ? data.accessToken : undefined,
      expiresAt: typeof data.expiresAt === 'number' ? data.expiresAt : undefined,
      transientError: Boolean(data.transientError) || res.status >= 500,
    };
  } catch {
    return { serverAuthEnabled: false, authenticated: false, transientError: true };
  }
}

export async function logoutServerSession(): Promise<void> {
  try {
    await fetch('/api/auth/session', {
      method: 'DELETE',
      credentials: 'same-origin',
    });
  } catch {
    // Best effort
  }
}

export function startServerOAuthLogin(options?: { selectAccount?: boolean }): void {
  const url = options?.selectAccount ? '/api/auth/login?prompt=select_account' : '/api/auth/login';
  window.location.assign(url);
}
