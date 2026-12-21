import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FormEvent,
} from 'react';
import {
  AlertCircle,
  Check,
  ChevronRight,
  Download,
  FileArchive,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  FolderOpen,
  FolderPlus,
  Home,
  Loader2,
  Pencil,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth.store';
import { isBoss } from '../lib/permissions';
import { downloadAndOpenAttachment } from '../lib/local-files';
import type { SharedBreadcrumb, SharedFile, SharedFolder } from '../types/domain';

const MAX_SHARED_FILE_BYTES = 1024 * 1024 * 1024;

interface UploadQueueItem {
  id: string;
  fileName: string;
  fileSize: number;
  progress: number;
  status: 'queued' | 'uploading' | 'done' | 'error';
  error?: string;
}

function formatFileSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatDateTime(iso: string): string {
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return dt.toLocaleString('vi-VN', {
    hour: '2-digit',
    minute: '2-digit',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  });
}

function getFileIcon(fileName: string, isImage: boolean) {
  if (isImage) return FileImage;
  const idx = fileName.lastIndexOf('.');
  const ext = idx >= 0 ? fileName.slice(idx + 1).toLowerCase() : '';
  if (['xls', 'xlsx', 'csv'].includes(ext)) return FileSpreadsheet;
  if (['zip', 'rar', '7z', 'tar', 'gz'].includes(ext)) return FileArchive;
  if (['mp4', 'mov', 'webm', 'avi', 'mkv'].includes(ext)) return FileVideo;
  if (['json', 'xml', 'js', 'ts', 'py', 'c', 'cpp', 'h', 'html', 'css', 'md'].includes(ext)) {
    return FileCode2;
  }
  return FileText;
}

export function SharedFilesPage() {
  const { user } = useAuthStore();
  const bossUser = isBoss(user);

  const [currentFolderId, setCurrentFolderId] = useState<string | null>(null);
  const [breadcrumbs, setBreadcrumbs] = useState<SharedBreadcrumb[]>([]);
  const [folders, setFolders] = useState<SharedFolder[]>([]);
  const [files, setFiles] = useState<SharedFile[]>([]);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [dragOver, setDragOver] = useState(false);

  const [createFolderOpen, setCreateFolderOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);

  const [editingFolderId, setEditingFolderId] = useState<string | null>(null);
  const [editingFolderName, setEditingFolderName] = useState('');
  const [editingFileId, setEditingFileId] = useState<string | null>(null);
  const [editingFileName, setEditingFileName] = useState('');

  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const pendingFilesRef = useRef<{ id: string; file: File; folderId: string | null }[]>([]);
  const uploadingRef = useRef(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setDebouncedSearch(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  const loadContent = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const searching = debouncedSearch.length > 0;
      const [folderList, fileList, crumbList] = await Promise.all([
        api.listSharedFolders(
          searching ? { search: debouncedSearch } : { parentId: currentFolderId },
        ),
        api.listSharedFiles(
          searching ? { search: debouncedSearch } : { folderId: currentFolderId },
        ),
        currentFolderId && !searching
          ? api.getSharedFolderBreadcrumbs(currentFolderId)
          : Promise.resolve<SharedBreadcrumb[]>([]),
      ]);
      setFolders(folderList);
      setFiles(fileList);
      setBreadcrumbs(crumbList);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải danh sách file chung');
    } finally {
      setLoading(false);
    }
  }, [currentFolderId, debouncedSearch]);

  useEffect(() => {
    void loadContent();
  }, [loadContent]);

  const canModify = (ownerId: string) => bossUser || user?.id === ownerId;

  const processUploadQueue = useCallback(async () => {
    if (uploadingRef.current) return;
    uploadingRef.current = true;
    let uploadedAny = false;

    try {
      while (pendingFilesRef.current.length > 0) {
        const next = pendingFilesRef.current.shift()!;
        setUploadQueue((prev) =>
          prev.map((item) =>
            item.id === next.id ? { ...item, status: 'uploading', progress: 0 } : item,
          ),
        );

        try {
          await api.uploadSharedFile(
            next.file,
            { folderId: next.folderId },
            (percent) => {
              setUploadQueue((prev) =>
                prev.map((item) =>
                  item.id === next.id ? { ...item, progress: percent } : item,
                ),
              );
            },
          );
          uploadedAny = true;
          setUploadQueue((prev) =>
            prev.map((item) =>
              item.id === next.id ? { ...item, status: 'done', progress: 100 } : item,
            ),
          );
        } catch (err) {
          const message = err instanceof Error ? err.message : 'Tải lên thất bại';
          setUploadQueue((prev) =>
            prev.map((item) =>
              item.id === next.id ? { ...item, status: 'error', error: message } : item,
            ),
          );
        }
      }
    } finally {
      uploadingRef.current = false;
      if (uploadedAny) {
        void loadContent();
      }
    }
  }, [loadContent]);

  const enqueueFiles = useCallback(
    (incoming: FileList | File[]) => {
      const list = Array.from(incoming);
      if (list.length === 0) return;

      const targetFolderId = debouncedSearch ? null : currentFolderId;
      const addedItems: UploadQueueItem[] = [];

      for (const file of list) {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        if (file.size > MAX_SHARED_FILE_BYTES) {
          addedItems.push({
            id,
            fileName: file.name,
            fileSize: file.size,
            progress: 0,
            status: 'error',
            error: 'Vượt quá giới hạn tối đa 1GB/tệp',
          });
          continue;
        }
        addedItems.push({
          id,
          fileName: file.name,
          fileSize: file.size,
          progress: 0,
          status: 'queued',
        });
        pendingFilesRef.current.push({ id, file, folderId: targetFolderId });
      }

      setUploadQueue((prev) => [...addedItems, ...prev].slice(0, 25));
      void processUploadQueue();
    },
    [currentFolderId, debouncedSearch, processUploadQueue],
  );

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      enqueueFiles(e.dataTransfer.files);
    }
  };

  const handleCreateFolder = async (e: FormEvent) => {
    e.preventDefault();
    const clean = newFolderName.trim();
    if (!clean || creatingFolder) return;

    setCreatingFolder(true);
    setError(null);
    try {
      await api.createSharedFolder({
        name: clean,
        parentId: debouncedSearch ? null : currentFolderId,
      });
      setNewFolderName('');
      setCreateFolderOpen(false);
      await loadContent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo thư mục');
    } finally {
      setCreatingFolder(false);
    }
  };

  const handleSaveFolderRename = async (folderId: string) => {
    const clean = editingFolderName.trim();
    if (!clean) return;
    setError(null);
    try {
      await api.renameSharedFolder(folderId, clean);
      setEditingFolderId(null);
      await loadContent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đổi tên thư mục');
    }
  };

  const handleDeleteFolder = async (folder: SharedFolder) => {
    const totalInside = folder._count.children + folder._count.files;
    const confirmMsg =
      totalInside > 0
        ? `Xóa thư mục "${folder.name}" cùng toàn bộ ${folder._count.children} thư mục con và ${folder._count.files} tệp bên trong?`
        : `Xóa thư mục "${folder.name}"?`;
    if (!window.confirm(confirmMsg)) return;

    setError(null);
    try {
      await api.deleteSharedFolder(folder.id);
      await loadContent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa thư mục');
    }
  };

  const handleSaveFileRename = async (fileId: string) => {
    const clean = editingFileName.trim();
    if (!clean) return;
    setError(null);
    try {
      await api.updateSharedFile(fileId, { fileName: clean });
      setEditingFileId(null);
      await loadContent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể đổi tên tệp');
    }
  };

  const handleDeleteFile = async (file: SharedFile) => {
    if (!window.confirm(`Xóa tệp "${file.fileName}"?`)) return;
    setError(null);
    try {
      await api.deleteSharedFile(file.id);
      await loadContent();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa tệp');
    }
  };

  const handleDownloadFile = async (file: SharedFile) => {
    if (downloadingId) return;
    setDownloadingId(file.id);
    setError(null);
    try {
      await downloadAndOpenAttachment(
        `shared-${file.id}`,
        `${file.downloadUrl}?download=1`,
        'File chung',
        file.fileName,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải tệp');
    } finally {
      setDownloadingId(null);
    }
  };

  const openFolder = (folderId: string | null) => {
    setSearchInput('');
    setDebouncedSearch('');
    setCurrentFolderId(folderId);
    setEditingFolderId(null);
    setEditingFileId(null);
  };

  const activeUploads = uploadQueue.filter(
    (item) => item.status === 'queued' || item.status === 'uploading',
  );

  return (
    <div
      className="relative flex h-full flex-col overflow-hidden bg-slate-50"
      onDragOver={(e) => {
        e.preventDefault();
        if (!dragOver) setDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget.contains(e.relatedTarget as Node)) return;
        setDragOver(false);
      }}
      onDrop={handleDrop}
    >
      {dragOver && (
        <div className="pointer-events-none absolute inset-3 z-40 flex flex-col items-center justify-center rounded-2xl border-2 border-dashed border-indigo-500 bg-indigo-50/90 backdrop-blur-[1px]">
          <Upload className="h-10 w-10 text-indigo-600" />
          <p className="mt-2 text-[15px] font-semibold text-indigo-800">
            Thả tệp vào đây để tải lên File chung
          </p>
          <p className="mt-0.5 text-xs text-indigo-600">Hỗ trợ nhiều tệp, tối đa 1GB / tệp</p>
        </div>
      )}

      <input
        ref={fileInputRef}
        type="file"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files) {
            enqueueFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      <div className="shrink-0 border-b border-slate-200 bg-white px-5 py-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-[20px] font-semibold tracking-tight text-slate-900">File chung</h1>
            <p className="mt-0.5 text-[13px] text-slate-500">
              Lưu trữ và chia sẻ tài liệu chung của công ty (tối đa 1GB/tệp)
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setCreateFolderOpen(true);
                setNewFolderName('');
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-slate-700 shadow-sm transition hover:border-indigo-300 hover:text-indigo-700"
            >
              <FolderPlus className="h-4 w-4 text-indigo-600" />
              Tạo thư mục
            </button>
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white shadow-sm transition hover:bg-indigo-700"
            >
              <Upload className="h-4 w-4" />
              Tải tệp lên
            </button>
          </div>
        </div>

        <div className="mt-3.5 flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
          <nav className="flex flex-wrap items-center gap-1 text-[13px]">
            <button
              type="button"
              onClick={() => openFolder(null)}
              className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1 font-medium transition ${
                currentFolderId === null && !debouncedSearch
                  ? 'bg-indigo-50 text-indigo-700'
                  : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
              }`}
            >
              <Home className="h-3.5 w-3.5" />
              File chung
            </button>
            {!debouncedSearch &&
              breadcrumbs.map((crumb, idx) => {
                const isLast = idx === breadcrumbs.length - 1;
                return (
                  <div key={crumb.id} className="flex items-center gap-1">
                    <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                    <button
                      type="button"
                      onClick={() => openFolder(crumb.id)}
                      className={`max-w-[200px] truncate rounded-md px-2 py-1 font-medium transition ${
                        isLast
                          ? 'bg-indigo-50 text-indigo-700'
                          : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                      }`}
                    >
                      {crumb.name}
                    </button>
                  </div>
                );
              })}
            {debouncedSearch && (
              <div className="flex items-center gap-1 text-slate-500">
                <ChevronRight className="h-3.5 w-3.5 text-slate-400" />
                <span className="rounded-md bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">
                  Kết quả tìm kiếm: “{debouncedSearch}”
                </span>
              </div>
            )}
          </nav>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Tìm thư mục, tài liệu..."
              className="w-full rounded-lg border border-slate-200 bg-slate-50 py-1.5 pr-8 pl-9 text-[13px] text-slate-800 placeholder:text-slate-400 focus:border-indigo-400 focus:bg-white focus:outline-none"
            />
            {searchInput && (
              <button
                type="button"
                onClick={() => {
                  setSearchInput('');
                  setDebouncedSearch('');
                }}
                className="absolute top-1/2 right-2.5 -translate-y-1/2 text-slate-400 hover:text-slate-600"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-5">
        {error && (
          <div className="mb-4 flex items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-[13px] text-rose-700">
            <div className="flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{error}</span>
            </div>
            <button
              type="button"
              onClick={() => setError(null)}
              className="text-rose-500 hover:text-rose-700"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {uploadQueue.length > 0 && (
          <div className="mb-4 rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-[12.5px] font-semibold text-slate-800">
                {activeUploads.length > 0
                  ? `Đang tải lên (${activeUploads.length} tệp còn lại)...`
                  : 'Tiến trình tải lên'}
              </span>
              {activeUploads.length === 0 && (
                <button
                  type="button"
                  onClick={() => setUploadQueue([])}
                  className="text-xs font-medium text-slate-500 hover:text-slate-700"
                >
                  Đóng
                </button>
              )}
            </div>
            <div className="space-y-2">
              {uploadQueue.map((item) => (
                <div key={item.id} className="rounded-lg bg-slate-50 px-3 py-2">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate font-medium text-slate-700">{item.fileName}</span>
                    <span className="shrink-0 tabular-nums text-slate-500">
                      {formatFileSize(item.fileSize)} ·{' '}
                      {item.status === 'done'
                        ? 'Hoàn tất'
                        : item.status === 'error'
                          ? item.error || 'Lỗi'
                          : `${item.progress}%`}
                    </span>
                  </div>
                  <div className="mt-1.5 h-1.5 w-full overflow-hidden rounded-full bg-slate-200">
                    <div
                      className={`h-full transition-all ${
                        item.status === 'error'
                          ? 'bg-rose-500'
                          : item.status === 'done'
                            ? 'bg-emerald-500'
                            : 'bg-indigo-600'
                      }`}
                      style={{ width: `${item.status === 'error' ? 100 : item.progress}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {createFolderOpen && (
          <form
            onSubmit={(e) => void handleCreateFolder(e)}
            className="mb-4 flex flex-col gap-2 rounded-xl border border-indigo-200 bg-white p-3.5 shadow-sm sm:flex-row sm:items-center"
          >
            <FolderPlus className="hidden h-5 w-5 shrink-0 text-indigo-600 sm:block" />
            <input
              type="text"
              autoFocus
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="Nhập tên thư mục mới (VD: Biểu mẫu, Tài liệu kỹ thuật...)"
              className="flex-1 rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] text-slate-800 focus:border-indigo-400 focus:outline-none"
            />
            <div className="flex items-center gap-2">
              <button
                type="submit"
                disabled={creatingFolder || !newFolderName.trim()}
                className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3.5 py-1.5 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
              >
                {creatingFolder && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Tạo
              </button>
              <button
                type="button"
                onClick={() => setCreateFolderOpen(false)}
                className="rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] font-medium text-slate-600 hover:bg-slate-100"
              >
                Hủy
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div className="flex items-center justify-center py-20 text-sm text-slate-500">
            <Loader2 className="mr-2 h-4 w-4 animate-spin text-indigo-600" />
            Đang tải danh sách tài liệu...
          </div>
        ) : folders.length === 0 && files.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-300 bg-white py-16 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-indigo-50 text-indigo-600">
              <FolderOpen className="h-6 w-6" />
            </div>
            <p className="mt-3 text-[15px] font-semibold text-slate-800">
              {debouncedSearch ? 'Không tìm thấy thư mục hoặc tệp phù hợp' : 'Chưa có tài liệu nào'}
            </p>
            <p className="mt-1 text-[13px] text-slate-500">
              {debouncedSearch
                ? 'Thử tìm bằng từ khóa khác.'
                : 'Tạo thư mục hoặc kéo thả tệp vào đây để bắt đầu lưu trữ.'}
            </p>
          </div>
        ) : (
          <div className="space-y-6">
            {folders.length > 0 && (
              <section>
                <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Thư mục ({folders.length})
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {folders.map((folder) => {
                    const editable = canModify(folder.createdBy);
                    const isEditing = editingFolderId === folder.id;
                    return (
                      <div
                        key={folder.id}
                        className="group flex items-center justify-between gap-2 rounded-xl border border-slate-200/90 bg-white p-3 shadow-sm transition hover:border-indigo-300"
                      >
                        {isEditing ? (
                          <div className="flex flex-1 items-center gap-1.5">
                            <input
                              type="text"
                              autoFocus
                              value={editingFolderName}
                              onChange={(e) => setEditingFolderName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') void handleSaveFolderRename(folder.id);
                                if (e.key === 'Escape') setEditingFolderId(null);
                              }}
                              className="min-w-0 flex-1 rounded border border-indigo-400 px-2 py-1 text-[13px] text-slate-800 focus:outline-none"
                            />
                            <button
                              type="button"
                              onClick={() => void handleSaveFolderRename(folder.id)}
                              className="rounded p-1 text-emerald-600 hover:bg-emerald-50"
                            >
                              <Check className="h-4 w-4" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingFolderId(null)}
                              className="rounded p-1 text-slate-400 hover:bg-slate-100"
                            >
                              <X className="h-4 w-4" />
                            </button>
                          </div>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openFolder(folder.id)}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
                                <Folder className="h-5 w-5" />
                              </div>
                              <div className="min-w-0 flex-1">
                                <div className="truncate text-[13.5px] font-semibold text-slate-800 group-hover:text-indigo-700">
                                  {folder.name}
                                </div>
                                <div className="mt-0.5 truncate text-[11.5px] text-slate-500">
                                  {folder._count.children > 0
                                    ? `${folder._count.children} thư mục · `
                                    : ''}
                                  {folder._count.files} tệp · {folder.creator.fullName}
                                </div>
                              </div>
                            </button>
                            {editable && (
                              <div className="flex shrink-0 items-center gap-0.5 opacity-0 transition group-hover:opacity-100">
                                <button
                                  type="button"
                                  title="Đổi tên thư mục"
                                  onClick={() => {
                                    setEditingFolderId(folder.id);
                                    setEditingFolderName(folder.name);
                                  }}
                                  className="rounded-md p-1.5 text-slate-400 hover:bg-slate-100 hover:text-indigo-600"
                                >
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                <button
                                  type="button"
                                  title="Xóa thư mục"
                                  onClick={() => void handleDeleteFolder(folder)}
                                  className="rounded-md p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {files.length > 0 && (
              <section>
                <h2 className="mb-2.5 text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Tệp tài liệu ({files.length})
                </h2>
                <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm">
                  <div className="divide-y divide-slate-100">
                    {files.map((file) => {
                      const Icon = getFileIcon(file.fileName, file.isImage);
                      const editable = canModify(file.uploadedBy);
                      const isEditing = editingFileId === file.id;
                      const isDownloading = downloadingId === file.id;

                      return (
                        <div
                          key={file.id}
                          className="flex flex-col gap-2 px-4 py-3 transition hover:bg-slate-50/80 sm:flex-row sm:items-center sm:justify-between"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3">
                            <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                              <Icon className="h-4.5 w-4.5" />
                            </div>
                            <div className="min-w-0 flex-1">
                              {isEditing ? (
                                <div className="flex items-center gap-1.5">
                                  <input
                                    type="text"
                                    autoFocus
                                    value={editingFileName}
                                    onChange={(e) => setEditingFileName(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === 'Enter') void handleSaveFileRename(file.id);
                                      if (e.key === 'Escape') setEditingFileId(null);
                                    }}
                                    className="min-w-0 flex-1 rounded border border-indigo-400 px-2 py-1 text-[13px] text-slate-800 focus:outline-none"
                                  />
                                  <button
                                    type="button"
                                    onClick={() => void handleSaveFileRename(file.id)}
                                    className="rounded p-1 text-emerald-600 hover:bg-emerald-50"
                                  >
                                    <Check className="h-4 w-4" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setEditingFileId(null)}
                                    className="rounded p-1 text-slate-400 hover:bg-slate-100"
                                  >
                                    <X className="h-4 w-4" />
                                  </button>
                                </div>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    onClick={() => void handleDownloadFile(file)}
                                    className="block max-w-full truncate text-left text-[13.5px] font-medium text-slate-800 hover:text-indigo-700 hover:underline"
                                  >
                                    {file.fileName}
                                  </button>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11.5px] text-slate-500">
                                    <span className="tabular-nums">
                                      {formatFileSize(file.fileSize)}
                                    </span>
                                    <span>·</span>
                                    <span>{file.uploader.fullName}</span>
                                    <span>·</span>
                                    <span className="tabular-nums">
                                      {formatDateTime(file.createdAt)}
                                    </span>
                                    {debouncedSearch && file.folder && (
                                      <>
                                        <span>·</span>
                                        <button
                                          type="button"
                                          onClick={() => openFolder(file.folder!.id)}
                                          className="inline-flex items-center gap-1 rounded bg-slate-100 px-1.5 py-0.5 text-[11px] font-medium text-slate-600 hover:bg-indigo-50 hover:text-indigo-700"
                                        >
                                          <Folder className="h-3 w-3" />
                                          {file.folder.name}
                                        </button>
                                      </>
                                    )}
                                  </div>
                                </>
                              )}
                            </div>
                          </div>

                          <div className="flex shrink-0 items-center justify-end gap-1">
                            <button
                              type="button"
                              disabled={isDownloading}
                              onClick={() => void handleDownloadFile(file)}
                              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-700 transition hover:border-indigo-300 hover:text-indigo-700 disabled:opacity-50"
                            >
                              {isDownloading ? (
                                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                              ) : (
                                <Download className="h-3.5 w-3.5" />
                              )}
                              Tải về
                            </button>
                            {editable && !isEditing && (
                              <>
                                <button
                                  type="button"
                                  title="Đổi tên tệp"
                                  onClick={() => {
                                    setEditingFileId(file.id);
                                    setEditingFileName(file.fileName);
                                  }}
                                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-slate-100 hover:text-indigo-600"
                                >
                                  <Pencil className="h-4 w-4" />
                                </button>
                                <button
                                  type="button"
                                  title="Xóa tệp"
                                  onClick={() => void handleDeleteFile(file)}
                                  className="rounded-lg p-1.5 text-slate-400 transition hover:bg-rose-50 hover:text-rose-600"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </section>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
