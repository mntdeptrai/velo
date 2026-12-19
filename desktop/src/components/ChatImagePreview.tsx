import { useEffect, useState } from 'react';
import { Download, FolderOpen, X } from 'lucide-react';
import { api } from '../api/client';

const blobUrlCache = new Map<string, string>();

interface ChatImagePreviewProps {
  url: string;
  alt: string;
  compact?: boolean;
  onOpenLightbox: (src: string) => void;
}

export function ChatImagePreview({
  url,
  alt,
  compact = false,
  onOpenLightbox,
}: ChatImagePreviewProps) {
  const [src, setSrc] = useState<string | null>(() => blobUrlCache.get(url) ?? null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const cached = blobUrlCache.get(url);
    if (cached) {
      setSrc(cached);
      setError(null);
      return;
    }

    let cancelled = false;
    setError(null);
    api
      .fetchAttachmentBlobUrl(url)
      .then((objectUrl) => {
        blobUrlCache.set(url, objectUrl);
        if (!cancelled) setSrc(objectUrl);
      })
      .catch((err) => {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Không thể tải ảnh');
        }
      });

    return () => {
      cancelled = true;
    };
  }, [url]);

  if (error) {
    return (
      <div className="rounded-xl border border-slate-200 bg-slate-100 px-3 py-2 text-[12px] text-slate-600">
        {error}
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={`${
          compact ? 'h-full w-full' : 'h-36 w-52'
        } animate-pulse rounded-xl bg-slate-200`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={() => onOpenLightbox(src)}
      className={
        compact
          ? 'block h-full w-full overflow-hidden bg-slate-100 transition hover:brightness-95 focus:outline-none'
          : 'block overflow-hidden rounded-xl border border-slate-200/80 bg-white shadow-sm transition hover:brightness-95 focus:outline-none'
      }
    >
      <img
        src={src}
        alt={alt}
        className={
          compact
            ? 'h-full w-full object-cover'
            : 'max-h-64 max-w-[260px] object-contain sm:max-w-[340px]'
        }
      />
    </button>
  );
}

interface ImageLightboxModalProps {
  src: string;
  title: string;
  savedLocalPath: string | null;
  onOpenExternal: () => void;
  onRevealFolder: (() => void) | null;
  onClose: () => void;
}

export function ImageLightboxModal({
  src,
  title,
  savedLocalPath,
  onOpenExternal,
  onRevealFolder,
  onClose,
}: ImageLightboxModalProps) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex flex-col bg-slate-950/90 backdrop-blur-sm"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex items-center justify-between gap-3 px-4 py-3 text-white"
      >
        <div className="min-w-0 truncate text-[13px] font-medium text-slate-200">{title}</div>
        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onOpenExternal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-white/20"
          >
            <Download className="h-3.5 w-3.5" />
            {savedLocalPath ? 'Mở bằng app' : 'Tải về'}
          </button>
          {savedLocalPath && onRevealFolder && (
            <button
              type="button"
              onClick={onRevealFolder}
              className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-white/20"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              Thư mục
            </button>
          )}
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="rounded-lg bg-white/10 p-1.5 text-white hover:bg-white/20"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      <div className="flex flex-1 items-center justify-center p-4">
        <img
          src={src}
          alt={title}
          onClick={(e) => e.stopPropagation()}
          className="max-h-[86vh] max-w-[94vw] rounded-lg object-contain shadow-2xl"
        />
      </div>
    </div>
  );
}
