import { afterEach, describe, expect, it, vi } from 'vitest';
import { findLatestFileMeta } from '../services/driveClient';

describe('driveClient', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('findLatestFileMeta selects newest file via modifiedTime desc and deletes older duplicates', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            files: [
              { id: 'newest-id', modifiedTime: '2026-12-16T10:05:00.000Z' },
              { id: 'older-id-1', modifiedTime: '2026-12-16T10:00:00.000Z' },
              { id: 'older-id-2', modifiedTime: '2026-12-16T09:55:00.000Z' },
            ],
          }),
          { status: 200 },
        ),
      )
      .mockResolvedValue(new Response(null, { status: 204 }));

    vi.stubGlobal('fetch', fetchMock);

    const latest = await findLatestFileMeta('tok-1', 'root-id', 'config.json');
    expect(latest).toEqual({
      id: 'newest-id',
      modifiedTime: '2026-12-16T10:05:00.000Z',
    });

    const firstUrl = String(fetchMock.mock.calls[0][0]);
    expect(firstUrl).toContain('orderBy=modifiedTime%20desc');

    // Wait for best-effort background DELETE calls for older duplicates
    await new Promise((r) => setTimeout(r, 10));
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(String(fetchMock.mock.calls[1][0])).toContain('/files/older-id-1');
    expect(String(fetchMock.mock.calls[2][0])).toContain('/files/older-id-2');
  });
});
