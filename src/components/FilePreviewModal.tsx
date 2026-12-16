import { useEffect, useState } from 'react';
import { Download, Loader2, X } from 'lucide-react';
import type { AttachmentMeta } from '../types/mycloud';
import { fetchDriveBlob } from '../services/driveClient';
import { decryptBinaryFile } from '../services/cryptoVault';
import { formatBytes } from '../services/markdownParser';

interface FilePreviewModalProps {
  attachment: AttachmentMeta;
  getValidToken: () => Promise<string>;
  masterPassword: string | null;
  onClose: () => void;
}

export function FilePreviewModal({
  attachment,
  getValidToken,
  masterPassword,
  onClose,
}: FilePreviewModalProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    const load = async () => {
      setLoading(true);
      setError(null);
      try {
        const token = await getValidToken();
        let blob = await fetchDriveBlob(token, attachment.driveFileId);
        if (attachment.isEncrypted) {
          if (!masterPassword) {
            throw new Error('Cần mở khóa Master Password để giải mã file này');
          }
          const buf = await blob.arrayBuffer();
          blob = await decryptBinaryFile(buf, masterPassword, attachment.mimeType);
        }
        if (!active) return;
        createdUrl = URL.createObjectURL(blob);
        setObjectUrl(createdUrl);
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Không thể tải xem trước');
        }
      } finally {
        if (active) setLoading(false);
      }
    };

    void load();
    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [attachment, getValidToken, masterPassword]);

  const handleDownload = () => {
    if (!objectUrl) return;
    const a = document.createElement('a');
    a.href = objectUrl;
    a.download = attachment.name;
    a.click();
  };

  const isImage = attachment.mimeType.startsWith('image/');
  const isVideo = attachment.mimeType.startsWith('video/');
  const isAudio = attachment.mimeType.startsWith('audio/');
  const isPdf = attachment.mimeType === 'application/pdf';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[90vh] flex flex-col rounded-xl bg-[var(--mc-surface)] border border-[var(--mc-border)] overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="h-12 px-4 flex items-center justify-between border-b border-[var(--mc-border)]">
          <div className="min-w-0 pr-4">
            <p className="text-sm font-medium truncate">{attachment.name}</p>
            <p className="text-[11px] text-[var(--mc-text-muted)]">
              {formatBytes(attachment.size)}
            </p>
          </div>
          <div className="flex items-center gap-2">
            {objectUrl && (
              <button
                type="button"
                onClick={handleDownload}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[var(--mc-accent)] hover:bg-[var(--mc-accent-hover)] text-white text-xs font-medium"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Tải về</span>
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Đóng"
              className="p-1.5 rounded-lg text-[var(--mc-text-muted)] hover:text-[var(--mc-text)]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        <div className="flex-1 min-h-[260px] flex items-center justify-center p-4 overflow-auto bg-black/30">
          {loading && <Loader2 className="w-6 h-6 animate-spin text-[var(--mc-accent)]" />}
          {error && <p className="text-sm text-red-400">{error}</p>}
          {!loading && !error && objectUrl && (
            <>
              {isImage && (
                <img
                  src={objectUrl}
                  alt={attachment.name}
                  className="max-w-full max-h-[75vh] object-contain rounded"
                />
              )}
              {isVideo && (
                <video
                  src={objectUrl}
                  controls
                  autoPlay
                  className="max-w-full max-h-[75vh] rounded"
                />
              )}
              {isAudio && <audio src={objectUrl} controls autoPlay className="w-full max-w-md" />}
              {isPdf && (
                <iframe
                  src={objectUrl}
                  title={attachment.name}
                  className="w-full h-[75vh] rounded border-0 bg-white"
                />
              )}
              {!isImage && !isVideo && !isAudio && !isPdf && (
                <div className="text-center space-y-3">
                  <p className="text-sm text-[var(--mc-text-muted)]">
                    Định dạng này không hỗ trợ xem trước trực tiếp.
                  </p>
                  <button
                    type="button"
                    onClick={handleDownload}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-[var(--mc-accent)] text-white text-sm"
                  >
                    <Download className="w-4 h-4" />
                    <span>Tải xuống {attachment.name}</span>
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
