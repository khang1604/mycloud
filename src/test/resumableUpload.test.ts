import { afterEach, describe, expect, it, vi } from 'vitest';
import { parseRangeEnd, startResumableUpload } from '../services/resumableUpload';

describe('resumableUpload', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses Google Drive Range header accurately', () => {
    expect(parseRangeEnd('bytes=0-1048575')).toBe(1048576);
    expect(parseRangeEnd(null)).toBeNull();
    expect(parseRangeEnd('invalid')).toBeNull();
  });

  it('uploads multi-chunk file and handles 308 -> 200 completion', async () => {
    const payload = new Uint8Array(1024);
    const blob = new Blob([payload], { type: 'application/octet-stream' });

    const fetchMock = vi
      .fn()
      // 1. Initiate session
      .mockResolvedValueOnce(
        new Response(null, {
          status: 200,
          headers: { Location: 'https://upload.example.com/session-1' },
        }),
      )
      // 2. First 512B chunk -> 308 Resume Incomplete
      .mockResolvedValueOnce(
        new Response(null, {
          status: 308,
          headers: { Range: 'bytes=0-511' },
        }),
      )
      // 3. Second 512B chunk -> 200 OK
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            id: 'drive-file-123',
            name: 'big.bin',
            mimeType: 'application/octet-stream',
            size: '1024',
          }),
          { status: 200 },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    const progressUpdates: number[] = [];
    const controller = startResumableUpload({
      file: blob,
      fileName: 'big.bin',
      mimeType: 'application/octet-stream',
      folderId: 'folder-1',
      accessToken: 'token-abc',
      chunkSize: 512,
      onProgress: (uploaded) => progressUpdates.push(uploaded),
    });

    const result = await controller.promise;
    expect(result.id).toBe('drive-file-123');
    expect(result.size).toBe(1024);
    expect(progressUpdates).toEqual([512, 1024]);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('retries chunk on transient 503 error', async () => {
    const blob = new Blob([new Uint8Array(256)], { type: 'text/plain' });

    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(null, {
          status: 200,
          headers: { Location: 'https://upload.example.com/session-2' },
        }),
      )
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ id: 'drive-retry-ok', name: 'note.txt', size: '256' }),
          { status: 200 },
        ),
      );

    vi.stubGlobal('fetch', fetchMock);

    const controller = startResumableUpload({
      file: blob,
      fileName: 'note.txt',
      mimeType: 'text/plain',
      folderId: 'folder-1',
      accessToken: 'token-abc',
      chunkSize: 512,
    });

    const result = await controller.promise;
    expect(result.id).toBe('drive-retry-ok');
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });
});
