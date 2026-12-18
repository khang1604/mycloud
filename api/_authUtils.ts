export const DRIVE_OAUTH_SCOPE =
  'https://www.googleapis.com/auth/drive.appdata https://www.googleapis.com/auth/userinfo.email https://www.googleapis.com/auth/userinfo.profile';

export const COOKIE_REFRESH = 'mc_rt';
export const COOKIE_STATE = 'mc_oauth_state';
export const REFRESH_MAX_AGE_SEC = 180 * 24 * 60 * 60; // 180 days

const HOST_HEADER_RE = /^[a-zA-Z0-9.-]+(:\d+)?$/;

export function getServerEnv(): Record<string, string | undefined> {
  return (
    (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env ?? {}
  );
}

export function getOAuthConfig(): {
  clientId: string;
  clientSecret: string;
  cookieSecret: string;
  enabled: boolean;
} {
  const env = getServerEnv();
  const clientId = (env.GOOGLE_CLIENT_ID || env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const clientSecret = (env.GOOGLE_CLIENT_SECRET || '').trim();
  const cookieSecret = (env.AUTH_COOKIE_SECRET || clientSecret).trim();
  return {
    clientId,
    clientSecret,
    cookieSecret,
    enabled: Boolean(clientId && clientSecret),
  };
}

export function getRequestOrigin(request: Request): string {
  const url = new URL(request.url);
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const forwardedProto = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  if (forwardedHost && HOST_HEADER_RE.test(forwardedHost)) {
    const proto = forwardedProto === 'http' || forwardedProto === 'https'
      ? forwardedProto
      : url.protocol.replace(':', '');
    return `${proto}://${forwardedHost}`;
  }
  return url.origin;
}

export function isSecureOrigin(origin: string): boolean {
  return origin.startsWith('https://');
}

export function parseCookies(cookieHeader: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!cookieHeader) return out;
  for (const part of cookieHeader.split(';')) {
    const eqIdx = part.indexOf('=');
    if (eqIdx <= 0) continue;
    const key = part.slice(0, eqIdx).trim();
    const val = part.slice(eqIdx + 1).trim();
    if (!key) continue;
    try {
      out[key] = decodeURIComponent(val);
    } catch {
      out[key] = val;
    }
  }
  return out;
}

export function buildCookie(
  name: string,
  value: string,
  options: { maxAge?: number; secure: boolean; path?: string },
): string {
  const parts = [
    `${name}=${encodeURIComponent(value)}`,
    `Path=${options.path ?? '/api/auth'}`,
    'HttpOnly',
    'SameSite=Lax',
  ];
  if (options.secure) {
    parts.push('Secure');
  }
  if (options.maxAge !== undefined) {
    parts.push(`Max-Age=${Math.max(0, Math.floor(options.maxAge))}`);
  }
  return parts.join('; ');
}

export function constantTimeEqual(a: string, b: string): boolean {
  const enc = new TextEncoder();
  const bytesA = enc.encode(a);
  const bytesB = enc.encode(b);
  if (bytesA.length !== bytesB.length) return false;
  let diff = 0;
  for (let i = 0; i < bytesA.length; i++) {
    diff |= bytesA[i] ^ bytesB[i];
  }
  return diff === 0;
}

function toBase64Url(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

function fromBase64Url(str: string): Uint8Array | null {
  try {
    const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export function randomToken(byteLength = 24): string {
  const bytes = globalThis.crypto.getRandomValues(new Uint8Array(byteLength));
  return toBase64Url(bytes);
}

async function deriveCookieKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const digest = await globalThis.crypto.subtle.digest(
    'SHA-256',
    enc.encode(`mycloud-oauth-cookie-v1:${secret}`),
  );
  return globalThis.crypto.subtle.importKey('raw', digest, { name: 'AES-GCM' }, false, usages);
}

export async function sealCookiePayload(data: unknown, secret: string): Promise<string> {
  const iv = globalThis.crypto.getRandomValues(new Uint8Array(12));
  const key = await deriveCookieKey(secret, ['encrypt']);
  const plaintext = new TextEncoder().encode(JSON.stringify(data));
  const ciphertext = await globalThis.crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    plaintext,
  );
  return `${toBase64Url(iv)}.${toBase64Url(new Uint8Array(ciphertext))}`;
}

export async function openCookiePayload<T>(sealed: string, secret: string): Promise<T | null> {
  const dotIdx = sealed.indexOf('.');
  if (dotIdx <= 0) return null;
  const iv = fromBase64Url(sealed.slice(0, dotIdx));
  const ciphertext = fromBase64Url(sealed.slice(dotIdx + 1));
  if (!iv || !ciphertext || iv.length !== 12) return null;

  try {
    const key = await deriveCookieKey(secret, ['decrypt']);
    const decrypted = await globalThis.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(iv) },
      key,
      toArrayBuffer(ciphertext),
    );
    return JSON.parse(new TextDecoder().decode(decrypted)) as T;
  } catch {
    return null;
  }
}

export function jsonNoStore(
  body: unknown,
  status = 200,
  setCookies: string[] = [],
): Response {
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
  });
  for (const cookie of setCookies) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(JSON.stringify(body), { status, headers });
}

export function redirectNoStore(location: string, setCookies: string[] = []): Response {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store',
  });
  for (const cookie of setCookies) {
    headers.append('Set-Cookie', cookie);
  }
  return new Response(null, { status: 302, headers });
}
