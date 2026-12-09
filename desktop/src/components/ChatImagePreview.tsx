import { useEffect, useState } from 'react';
import { api } from '../api/client';

const blobUrlCache = new Map<string, string>();

interface ChatImagePreviewProps {
  url: string;
  alt: string;
  mine: boolean;
  onOpen: () => void;
}

export function ChatImagePreview({ url, alt, mine, onOpen }: ChatImagePreviewProps) {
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
      <div
        className={`rounded-lg px-2.5 py-2 text-[12px] ${
          mine ? 'bg-indigo-500/40 text-indigo-100' : 'bg-slate-200/70 text-slate-600'
        }`}
      >
        {error}
      </div>
    );
  }

  if (!src) {
    return (
      <div
        className={`h-36 w-52 animate-pulse rounded-lg ${
          mine ? 'bg-indigo-500/40' : 'bg-slate-200'
        }`}
      />
    );
  }

  return (
    <button
      type="button"
      onClick={onOpen}
      className="block overflow-hidden rounded-lg text-left focus:outline-none"
    >
      <img
        src={src}
        alt={alt}
        className="max-h-64 max-w-[260px] rounded-lg object-contain transition hover:opacity-95 sm:max-w-[320px]"
      />
    </button>
  );
}
