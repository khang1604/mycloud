import { describe, expect, it } from 'vitest';
import {
  blobToArrayBuffer,
  decryptBinaryFile,
  decryptVault,
  encryptBinaryFile,
  encryptVault,
  generatePassword,
} from '../services/cryptoVault';
import type { VaultData } from '../types/mycloud';

describe('cryptoVault', () => {
  const sampleVault: VaultData = {
    version: 1,
    passwords: [
      {
        id: 'p1',
        title: 'GitHub',
        username: 'dev@example.com',
        password: 'super-secret-password',
        url: 'https://github.com',
        notes: 'work account',
        updatedAt: '2026-12-16T00:00:00.000Z',
      },
    ],
    lockedMessages: [
      {
        id: 'm1',
        channelId: 'private',
        text: 'Private note #secret',
        createdAt: '2026-12-16T00:00:00.000Z',
        tags: ['#secret'],
      },
    ],
  };

  it('encrypts and decrypts vault roundtrip with correct master password', async () => {
    const encrypted = await encryptVault(sampleVault, 'correct-horse-battery');
    expect(encrypted.ciphertext).not.toContain('super-secret-password');

    const decrypted = await decryptVault(encrypted, 'correct-horse-battery');
    expect(decrypted).toEqual(sampleVault);
  });

  it('rejects decryption with wrong master password', async () => {
    const encrypted = await encryptVault(sampleVault, 'my-master-pw');
    await expect(decryptVault(encrypted, 'wrong-master-pw')).rejects.toThrow();
  });

  it('generates unique salt and iv on every encryption', async () => {
    const a = await encryptVault(sampleVault, 'same-pw');
    const b = await encryptVault(sampleVault, 'same-pw');
    expect(a.salt).not.toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it('encrypts and decrypts binary file blobs', async () => {
    const file = new File(['hello-binary-content'], 'secret.txt', { type: 'text/plain' });
    const encryptedBlob = await encryptBinaryFile(file, 'file-pw');
    const encryptedBuf = await blobToArrayBuffer(encryptedBlob);
    const decryptedBlob = await decryptBinaryFile(encryptedBuf, 'file-pw', 'text/plain');
    const decryptedBuf = await blobToArrayBuffer(decryptedBlob);
    expect(new TextDecoder().decode(decryptedBuf)).toBe('hello-binary-content');
  });

  it('generates password matching length and character class constraints', () => {
    const pw = generatePassword({
      length: 24,
      uppercase: true,
      lowercase: true,
      numbers: true,
      symbols: true,
    });
    expect(pw).toHaveLength(24);
    expect(/[A-Z]/.test(pw)).toBe(true);
    expect(/[a-z]/.test(pw)).toBe(true);
    expect(/[0-9]/.test(pw)).toBe(true);
    expect(/[^A-Za-z0-9]/.test(pw)).toBe(true);
  });
});
