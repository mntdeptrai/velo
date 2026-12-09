import { api } from '../api/client';

const STORAGE_KEY = 'velo_local_files';

export interface SavedLocalFile {
  relativePath: string;
  absolutePath: string;
  fileName: string;
  savedAt: string;
}

export function isTauriRuntime(): boolean {
  return typeof window !== 'undefined' && '__TAURI_INTERNALS__' in window;
}

function sanitizeSegment(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\.\./g, '_')
    .trim();
  return cleaned.slice(0, 120) || fallback;
}

function readRegistry(): Record<string, SavedLocalFile> {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, SavedLocalFile>;
  } catch {
    return {};
  }
}

function writeRegistry(data: Record<string, SavedLocalFile>): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(data));
  } catch {
  }
}

export function getSavedLocalFile(messageId: string): SavedLocalFile | null {
  const registry = readRegistry();
  return registry[messageId] ?? null;
}

function removeSavedLocalFile(messageId: string): void {
  const registry = readRegistry();
  if (registry[messageId]) {
    delete registry[messageId];
    writeRegistry(registry);
  }
}

export async function saveBytesToLocalVelo(
  messageId: string,
  folderName: string,
  fileName: string,
  bytes: Uint8Array,
): Promise<SavedLocalFile | null> {
  if (!isTauriRuntime()) return null;

  const fsPlugin = await import('@tauri-apps/plugin-fs');
  const pathApi = await import('@tauri-apps/api/path');

  const safeFolder = sanitizeSegment(folderName, 'Chung');
  const safeFile = sanitizeSegment(fileName, 'attachment');
  const uniqueFile = `${messageId.slice(0, 8)}-${safeFile}`;
  const relativeDir = `Velo/${safeFolder}`;
  const relativePath = `${relativeDir}/${uniqueFile}`;

  await fsPlugin.mkdir(relativeDir, {
    baseDir: fsPlugin.BaseDirectory.Document,
    recursive: true,
  });

  await fsPlugin.writeFile(relativePath, bytes, {
    baseDir: fsPlugin.BaseDirectory.Document,
  });

  const docsDir = await pathApi.documentDir();
  const absolutePath = await pathApi.join(docsDir, 'Velo', safeFolder, uniqueFile);

  const entry: SavedLocalFile = {
    relativePath,
    absolutePath,
    fileName: safeFile,
    savedAt: new Date().toISOString(),
  };

  const registry = readRegistry();
  registry[messageId] = entry;
  writeRegistry(registry);

  return entry;
}

export async function openLocalAttachment(absolutePath: string): Promise<void> {
  const opener = await import('@tauri-apps/plugin-opener');
  await opener.openPath(absolutePath);
}

export async function revealLocalAttachment(absolutePath: string): Promise<void> {
  const opener = await import('@tauri-apps/plugin-opener');
  await opener.revealItemInDir(absolutePath);
}

export async function downloadAndOpenAttachment(
  messageId: string,
  attachmentUrl: string,
  folderName: string,
  fileName: string,
): Promise<SavedLocalFile | null> {
  if (isTauriRuntime()) {
    const existing = getSavedLocalFile(messageId);
    if (existing) {
      const fsPlugin = await import('@tauri-apps/plugin-fs');
      const stillExists = await fsPlugin.exists(existing.relativePath, {
        baseDir: fsPlugin.BaseDirectory.Document,
      });
      if (stillExists) {
        await openLocalAttachment(existing.absolutePath);
        return existing;
      }
      removeSavedLocalFile(messageId);
    }

    const bytes = await api.fetchAttachmentBytes(attachmentUrl);
    const saved = await saveBytesToLocalVelo(messageId, folderName, fileName, bytes);
    if (saved) {
      await openLocalAttachment(saved.absolutePath);
    }
    return saved;
  }

  const blobUrl = await api.fetchAttachmentBlobUrl(attachmentUrl);
  const win = window.open(blobUrl, '_blank', 'noopener,noreferrer');
  if (!win) {
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = fileName;
    link.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(blobUrl), 60_000);
  return null;
}

const RESIZABLE_IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_IMAGE_DIMENSION = 1920;
const MAX_UNCOMPRESSED_BYTES = 1.5 * 1024 * 1024;

export async function resizeImageIfNeeded(file: File): Promise<File> {
  if (!RESIZABLE_IMAGE_TYPES.has(file.type) || typeof document === 'undefined') {
    return file;
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Invalid image'));
      el.src = objectUrl;
    });

    const maxSide = Math.max(img.naturalWidth, img.naturalHeight);
    if (maxSide <= MAX_IMAGE_DIMENSION && file.size <= MAX_UNCOMPRESSED_BYTES) {
      return file;
    }

    const scale = maxSide > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / maxSide : 1;
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.drawImage(img, 0, 0, width, height);

    const targetType = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/webp';
    const targetExt = targetType === 'image/jpeg' ? '.jpg' : '.webp';
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, targetType, 0.85),
    );
    if (!blob || (maxSide <= MAX_IMAGE_DIMENSION && blob.size >= file.size)) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'image';
    return new File([blob], `${baseName}${targetExt}`, {
      type: targetType,
      lastModified: file.lastModified,
    });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
