import type { EncryptedVaultPayload, VaultData } from '../types/mycloud';

const PBKDF2_ITERATIONS = 600_000;
const SALT_BYTES = 16;
const IV_BYTES = 12;
const FILE_MAGIC = new Uint8Array([0x4d, 0x43, 0x45, 0x31]); // "MCE1"

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

function fromBase64(b64: string): Uint8Array {
  const binary = atob(b64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

export async function deriveAesKey(masterPassword: string, salt: Uint8Array): Promise<CryptoKey> {
  const enc = new TextEncoder();
  const keyMaterial = await crypto.subtle.importKey(
    'raw',
    enc.encode(masterPassword),
    'PBKDF2',
    false,
    ['deriveKey'],
  );

  return crypto.subtle.deriveKey(
    {
      name: 'PBKDF2',
      salt: toArrayBuffer(salt),
      iterations: PBKDF2_ITERATIONS,
      hash: 'SHA-256',
    },
    keyMaterial,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

export async function encryptVault(
  data: VaultData,
  masterPassword: string,
): Promise<EncryptedVaultPayload> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesKey(masterPassword, salt);
  const plaintext = new TextEncoder().encode(JSON.stringify(data));

  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    plaintext,
  );

  return {
    version: 1,
    kdf: 'PBKDF2-SHA256',
    iterations: PBKDF2_ITERATIONS,
    salt: toBase64(salt),
    iv: toBase64(iv),
    ciphertext: toBase64(new Uint8Array(encrypted)),
  };
}

export async function decryptVault(
  payload: EncryptedVaultPayload,
  masterPassword: string,
): Promise<VaultData> {
  const salt = fromBase64(payload.salt);
  const iv = fromBase64(payload.iv);
  const ciphertext = fromBase64(payload.ciphertext);
  const key = await deriveAesKey(masterPassword, salt);

  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext),
  );

  const parsed = JSON.parse(new TextDecoder().decode(decrypted)) as VaultData;
  return {
    version: parsed.version ?? 1,
    passwords: Array.isArray(parsed.passwords) ? parsed.passwords : [],
    lockedMessages: Array.isArray(parsed.lockedMessages) ? parsed.lockedMessages : [],
  };
}

export async function blobToArrayBuffer(blob: Blob): Promise<ArrayBuffer> {
  if (typeof blob.arrayBuffer === 'function') {
    return blob.arrayBuffer();
  }
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as ArrayBuffer);
    reader.onerror = () => reject(reader.error ?? new Error('Failed to read blob'));
    reader.readAsArrayBuffer(blob);
  });
}

export async function encryptBinaryFile(file: Blob, masterPassword: string): Promise<Blob> {
  const salt = crypto.getRandomValues(new Uint8Array(SALT_BYTES));
  const iv = crypto.getRandomValues(new Uint8Array(IV_BYTES));
  const key = await deriveAesKey(masterPassword, salt);
  const buffer = await blobToArrayBuffer(file);

  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    buffer,
  );

  return new Blob([FILE_MAGIC, salt, iv, encrypted], { type: 'application/octet-stream' });
}

export async function decryptBinaryFile(
  encryptedBuffer: ArrayBuffer,
  masterPassword: string,
  originalMimeType: string,
): Promise<Blob> {
  const view = new Uint8Array(encryptedBuffer);
  if (view.length < FILE_MAGIC.length + SALT_BYTES + IV_BYTES) {
    throw new Error('Invalid encrypted file format');
  }
  for (let i = 0; i < FILE_MAGIC.length; i++) {
    if (view[i] !== FILE_MAGIC[i]) {
      throw new Error('Unsupported encrypted file header');
    }
  }

  let offset = FILE_MAGIC.length;
  const salt = view.subarray(offset, offset + SALT_BYTES);
  offset += SALT_BYTES;
  const iv = view.subarray(offset, offset + IV_BYTES);
  offset += IV_BYTES;
  const ciphertext = view.subarray(offset);

  const key = await deriveAesKey(masterPassword, salt);
  const decrypted = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext),
  );

  return new Blob([decrypted], { type: originalMimeType || 'application/octet-stream' });
}

export interface PasswordGenOptions {
  length: number;
  uppercase: boolean;
  lowercase: boolean;
  numbers: boolean;
  symbols: boolean;
}

const CHARSETS = {
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  numbers: '0123456789',
  symbols: '!@#$%^&*()-_=+[]{}|;:,.<>?',
};

export function generatePassword(options: PasswordGenOptions): string {
  const pools: string[] = [];
  if (options.uppercase) pools.push(CHARSETS.uppercase);
  if (options.lowercase) pools.push(CHARSETS.lowercase);
  if (options.numbers) pools.push(CHARSETS.numbers);
  if (options.symbols) pools.push(CHARSETS.symbols);

  if (pools.length === 0) {
    pools.push(CHARSETS.lowercase, CHARSETS.numbers);
  }

  const allChars = pools.join('');
  const length = Math.max(8, Math.min(128, options.length));
  const result: string[] = [];

  // Guarantee at least one character from each selected pool
  for (const pool of pools) {
    if (result.length < length) {
      result.push(pool[randomInt(pool.length)]);
    }
  }

  while (result.length < length) {
    result.push(allChars[randomInt(allChars.length)]);
  }

  // Fisher-Yates shuffle with CSPRNG
  for (let i = result.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result.join('');
}

function randomInt(max: number): number {
  const array = new Uint32Array(1);
  const limit = Math.floor(0x1_0000_0000 / max) * max;
  let value: number;
  do {
    crypto.getRandomValues(array);
    value = array[0];
  } while (value >= limit);
  return value % max;
}
