const RESUMABLE_INIT_URL =
  'https://www.googleapis.com/upload/drive/v3/files?uploadType=resumable&fields=id,name,mimeType,size,webViewLink,webContentLink';

export const DEFAULT_CHUNK_SIZE = 8 * 1024 * 1024; // 8 MB (multiple of 256 KB required by Drive)
const MAX_CHUNK_RETRIES = 3;

export interface ResumableUploadResult {
  id: string;
  name: string;
  mimeType: string;
  size: number;
  webViewLink?: string;
  webContentLink?: string;
}

export interface ResumableUploadController {
  pause: () => void;
  resume: () => void;
  cancel: () => void;
  promise: Promise<ResumableUploadResult>;
}

export interface ResumableUploadOptions {
  file: Blob;
  fileName: string;
  mimeType: string;
  folderId: string;
  accessToken: string;
  chunkSize?: number;
  onProgress?: (bytesUploaded: number, speedBps: number) => void;
  onStatusChange?: (status: 'uploading' | 'paused') => void;
}

export function parseRangeEnd(rangeHeader: string | null): number | null {
  if (!rangeHeader) return null;
  const match = /bytes=0-(\d+)/i.exec(rangeHeader);
  if (!match) return null;
  return Number(match[1]) + 1;
}

async function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function startResumableUpload(options: ResumableUploadOptions): ResumableUploadController {
  const chunkSize = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  let paused = false;
  let cancelled = false;
  let resumeResolver: (() => void) | null = null;
  let activeAbort: AbortController | null = null;

  const waitIfPaused = async (): Promise<void> => {
    if (!paused) return;
    options.onStatusChange?.('paused');
    await new Promise<void>((resolve) => {
      resumeResolver = resolve;
    });
    if (!cancelled) {
      options.onStatusChange?.('uploading');
    }
  };

  const promise = (async (): Promise<ResumableUploadResult> => {
    const totalSize = options.file.size;

    // 1. Initiate resumable upload session
    const initRes = await fetch(RESUMABLE_INIT_URL, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${options.accessToken}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': options.mimeType || 'application/octet-stream',
        'X-Upload-Content-Length': String(totalSize),
      },
      body: JSON.stringify({
        name: options.fileName,
        parents: [options.folderId],
      }),
    });

    if (initRes.status === 401) throw new Error('TOKEN_EXPIRED');
    if (!initRes.ok) {
      throw new Error(`Không thể khởi tạo phiên tải lên (${initRes.status})`);
    }

    const sessionUri = initRes.headers.get('Location');
    if (!sessionUri) {
      throw new Error('Google Drive không trả về Location URI cho Resumable Upload');
    }

    // Handle 0-byte files cleanly
    if (totalSize === 0) {
      const emptyRes = await fetch(sessionUri, {
        method: 'PUT',
        headers: { 'Content-Length': '0' },
      });
      if (!emptyRes.ok) throw new Error(`Upload empty file failed (${emptyRes.status})`);
      const data = (await emptyRes.json()) as {
        id: string;
        name: string;
        mimeType?: string;
        size?: string;
        webViewLink?: string;
        webContentLink?: string;
      };
      options.onProgress?.(0, 0);
      return {
        id: data.id,
        name: data.name,
        mimeType: data.mimeType || options.mimeType,
        size: Number(data.size ?? 0),
        webViewLink: data.webViewLink,
        webContentLink: data.webContentLink,
      };
    }

    // 2. Stream chunks
    let offset = 0;
    while (offset < totalSize) {
      if (cancelled) throw new Error('UPLOAD_CANCELLED');
      await waitIfPaused();
      if (cancelled) throw new Error('UPLOAD_CANCELLED');

      const end = Math.min(offset + chunkSize, totalSize);
      const chunk = options.file.slice(offset, end);
      const contentRange = `bytes ${offset}-${end - 1}/${totalSize}`;

      let attempt = 0;
      let chunkDone = false;

      while (!chunkDone) {
        if (cancelled) throw new Error('UPLOAD_CANCELLED');
        await waitIfPaused();
        if (cancelled) throw new Error('UPLOAD_CANCELLED');

        activeAbort = new AbortController();
        const t0 = performance.now();

        try {
          const putRes = await fetch(sessionUri, {
            method: 'PUT',
            headers: {
              'Content-Range': contentRange,
            },
            body: chunk,
            signal: activeAbort.signal,
          });

          if (putRes.status === 200 || putRes.status === 201) {
            const elapsedSec = Math.max(0.05, (performance.now() - t0) / 1000);
            options.onProgress?.(totalSize, (end - offset) / elapsedSec);
            const data = (await putRes.json()) as {
              id: string;
              name: string;
              mimeType?: string;
              size?: string;
              webViewLink?: string;
              webContentLink?: string;
            };
            return {
              id: data.id,
              name: data.name,
              mimeType: data.mimeType || options.mimeType,
              size: Number(data.size ?? totalSize),
              webViewLink: data.webViewLink,
              webContentLink: data.webContentLink,
            };
          }

          if (putRes.status === 308) {
            const serverOffset = parseRangeEnd(putRes.headers.get('Range'));
            const nextOffset = serverOffset ?? end;
            const elapsedSec = Math.max(0.05, (performance.now() - t0) / 1000);
            options.onProgress?.(nextOffset, (nextOffset - offset) / elapsedSec);
            offset = nextOffset;
            chunkDone = true;
            continue;
          }

          if (putRes.status === 401) throw new Error('TOKEN_EXPIRED');

          if ((putRes.status === 429 || putRes.status >= 500) && attempt < MAX_CHUNK_RETRIES) {
            attempt += 1;
            await sleep(500 * 2 ** attempt);
            continue;
          }

          throw new Error(`Upload chunk thất bại (HTTP ${putRes.status})`);
        } catch (err) {
          if (cancelled) throw new Error('UPLOAD_CANCELLED');
          if (paused && err instanceof DOMException && err.name === 'AbortError') {
            await waitIfPaused();
            continue;
          }
          if (err instanceof Error && (err.message === 'TOKEN_EXPIRED' || err.message.startsWith('Upload chunk'))) {
            throw err;
          }
          if (attempt < MAX_CHUNK_RETRIES) {
            attempt += 1;
            await sleep(500 * 2 ** attempt);
            continue;
          }
          throw err;
        }
      }
    }

    throw new Error('Upload kết thúc bất thường');
  })();

  return {
    pause: () => {
      paused = true;
      activeAbort?.abort();
    },
    resume: () => {
      paused = false;
      const r = resumeResolver;
      resumeResolver = null;
      r?.();
    },
    cancel: () => {
      cancelled = true;
      paused = false;
      activeAbort?.abort();
      const r = resumeResolver;
      resumeResolver = null;
      r?.();
    },
    promise,
  };
}
