import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  FileText,
  FolderOpen,
  Image as ImageIcon,
  Paperclip,
  Trash2,
  X,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { canManageTasks, canUpdateTaskProgress } from '../lib/permissions';
import {
  downloadAndOpenAttachment,
  getSavedLocalFile,
  isTauriRuntime,
  resizeImageIfNeeded,
  revealLocalAttachment,
  saveBytesToLocalVelo,
  type SavedLocalFile,
} from '../lib/local-files';
import {
  formatDateTime,
  PROJECT_STAGES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../lib/workspace';
import type {
  Project,
  Task,
  TaskAttachment,
  TaskPriority,
  TaskStatus,
} from '../types/domain';

interface TaskDrawerProps {
  task: Task;
  project: Project | null;
  onClose: () => void;
}

export function TaskDrawer({ task, project, onClose }: TaskDrawerProps) {
  const { user } = useAuthStore();
  const { loadProjectDetail, refreshProjects, loadMyTasks } = useWorkspaceStore();

  const canFullEdit = canManageTasks(user, project);
  const canUpdate = canUpdateTaskProgress(user, project, task);
  const folderName = project?.code || task.projectCode || 'BaoCao';

  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [progressPercent, setProgressPercent] = useState(task.progressPercent);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [attachments, setAttachments] = useState<TaskAttachment[]>([]);
  const [loadingAttachments, setLoadingAttachments] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [localFiles, setLocalFiles] = useState<Record<string, SavedLocalFile | null>>({});
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setTitle(task.title);
    setDescription(task.description ?? '');
    setPriority(task.priority);
    setStatus(task.status);
    setProgressPercent(task.progressPercent);
    setError(null);
  }, [task]);

  useEffect(() => {
    let cancelled = false;
    setLoadingAttachments(true);
    api
      .listTaskAttachments(task.id)
      .then((rows) => {
        if (cancelled) return;
        setAttachments(rows);
        const mapped: Record<string, SavedLocalFile | null> = {};
        for (const row of rows) {
          mapped[row.id] = getSavedLocalFile(row.id);
        }
        setLocalFiles(mapped);
      })
      .catch((err) => {
        if (cancelled) return;
        setError(err instanceof Error ? err.message : 'Không thể tải tệp báo cáo');
      })
      .finally(() => {
        if (!cancelled) setLoadingAttachments(false);
      });
    return () => {
      cancelled = true;
    };
  }, [task.id]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.updateTask(task.id, {
        ...(canFullEdit
          ? { title: title.trim(), description: description.trim() || null, priority }
          : {}),
        status,
        progressPercent: status === 'done' ? 100 : progressPercent,
      });
      await Promise.all([
        refreshProjects(),
        loadMyTasks(),
        loadProjectDetail(task.projectId),
      ]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu cập nhật task');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!window.confirm(`Xóa task "${task.title}"?`)) return;
    setSaving(true);
    setError(null);
    try {
      await api.deleteTask(task.id);
      await Promise.all([
        refreshProjects(),
        loadMyTasks(),
        loadProjectDetail(task.projectId),
      ]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa task');
    } finally {
      setSaving(false);
    }
  };

  const handleUploadFile = async (event: ChangeEvent<HTMLInputElement>) => {
    const rawFile = event.target.files?.[0];
    event.target.value = '';
    if (!rawFile) return;

    setUploading(true);
    setError(null);
    try {
      const file = await resizeImageIfNeeded(rawFile);
      const created = await api.uploadTaskAttachment(task.id, file);
      if (isTauriRuntime()) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        const saved = await saveBytesToLocalVelo(created.id, folderName, file.name, bytes);
        if (saved) {
          setLocalFiles((prev) => ({ ...prev, [created.id]: saved }));
        }
      }
      setAttachments((prev) => [created, ...prev]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tải lên tệp báo cáo');
    } finally {
      setUploading(false);
    }
  };

  const handleOpenAttachment = async (att: TaskAttachment) => {
    setError(null);
    try {
      const saved = await downloadAndOpenAttachment(
        att.id,
        att.attachmentUrl,
        folderName,
        att.fileName,
      );
      if (saved) {
        setLocalFiles((prev) => ({ ...prev, [att.id]: saved }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở tệp báo cáo');
    }
  };

  const handleRevealAttachment = async (att: TaskAttachment) => {
    const saved = localFiles[att.id];
    if (!saved) return;
    try {
      await revealLocalAttachment(saved.absolutePath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể mở thư mục');
    }
  };

  const handleDeleteAttachment = async (att: TaskAttachment) => {
    if (!window.confirm(`Xóa tệp báo cáo "${att.fileName}"?`)) return;
    setError(null);
    try {
      await api.deleteTaskAttachment(task.id, att.id);
      setAttachments((prev) => prev.filter((item) => item.id !== att.id));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể xóa tệp báo cáo');
    }
  };

  const stageLabel = PROJECT_STAGES.find((s) => s.key === task.stage)?.label ?? task.stage;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/40">
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white shadow-xl">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <div>
            <span className="rounded bg-indigo-50 px-2 py-0.5 text-[11px] font-semibold uppercase text-indigo-700">
              {stageLabel}
            </span>
            <h2 className="mt-1 text-[16px] font-semibold text-slate-900">Chi tiết Task</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto p-5 text-xs">
          <div>
            <label className="mb-1 block font-semibold text-stone-600">Tiêu đề</label>
            <input
              disabled={!canFullEdit}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm font-semibold text-stone-900 outline-none focus:border-stone-900 disabled:bg-stone-50"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Trạng thái</label>
              <select
                disabled={!canUpdate}
                value={status}
                onChange={(e) => {
                  const next = e.target.value as TaskStatus;
                  setStatus(next);
                  if (next === 'done') setProgressPercent(100);
                }}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-stone-900 disabled:bg-stone-50"
              >
                {TASK_STATUSES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block font-semibold text-stone-600">Ưu tiên</label>
              <select
                disabled={!canFullEdit}
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-stone-900 disabled:bg-stone-50"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <div className="mb-1 flex justify-between font-semibold text-stone-600">
              <span>Tiến độ hoàn thành</span>
              <span className="text-stone-900">{progressPercent}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={100}
              step={5}
              disabled={!canUpdate}
              value={progressPercent}
              onChange={(e) => setProgressPercent(Number(e.target.value))}
              className="w-full accent-indigo-600"
            />
          </div>

          <div className="rounded-xl border border-stone-200 bg-stone-50 p-3">
            <div className="mb-1.5 font-semibold text-stone-600">Phân công &amp; Thời hạn</div>
            <div className="space-y-1 text-stone-700">
              <div>Ước tính: {task.estimateHours} giờ</div>
              <div>Deadline: {formatDateTime(task.deadline)}</div>
              <div className="pt-1">
                {task.assignees.map((a) => (
                  <span
                    key={a.id}
                    className="mr-1.5 mb-1 inline-block rounded-full border border-stone-200 bg-white px-2 py-0.5 text-[11px]"
                  >
                    {a.user.fullName} ({a.role})
                  </span>
                ))}
              </div>
            </div>
          </div>

          <div>
            <label className="mb-1 block font-semibold text-stone-600">Mô tả</label>
            <textarea
              rows={4}
              disabled={!canFullEdit}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs outline-none focus:border-stone-900 disabled:bg-stone-50"
            />
          </div>

          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
            <div className="mb-2 flex items-center justify-between gap-2">
              <span className="font-semibold text-stone-600">
                Tệp báo cáo đính kèm ({attachments.length})
              </span>
              {canUpdate && (
                <>
                  <input
                    ref={fileInputRef}
                    type="file"
                    onChange={(e) => void handleUploadFile(e)}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={uploading}
                    onClick={() => fileInputRef.current?.click()}
                    className="inline-flex items-center gap-1 rounded-lg border border-indigo-200 bg-white px-2.5 py-1 text-[11px] font-medium text-indigo-700 hover:bg-indigo-50 disabled:opacity-50"
                  >
                    <Paperclip className="h-3 w-3" />
                    {uploading ? 'Đang tải...' : 'Đính kèm file'}
                  </button>
                </>
              )}
            </div>

            {loadingAttachments ? (
              <div className="py-2 text-[11px] text-slate-500">Đang tải tệp đính kèm...</div>
            ) : attachments.length === 0 ? (
              <div className="py-2 text-[11px] text-slate-500">Chưa có tệp báo cáo nào.</div>
            ) : (
              <div className="space-y-2">
                {attachments.map((att) => {
                  const local = localFiles[att.id];
                  const canRemove = canFullEdit || att.senderId === user?.id;
                  return (
                    <div
                      key={att.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 bg-white px-2.5 py-2"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        {att.messageType === 'image' ? (
                          <ImageIcon className="h-4 w-4 shrink-0 text-indigo-600" />
                        ) : (
                          <FileText className="h-4 w-4 shrink-0 text-slate-500" />
                        )}
                        <div className="min-w-0">
                          <div className="truncate font-medium text-slate-800" title={att.fileName}>
                            {att.fileName}
                          </div>
                          <div className="truncate text-[10px] text-slate-500">
                            {att.sender.fullName} · {formatDateTime(att.createdAt)}
                          </div>
                        </div>
                      </div>

                      <div className="flex shrink-0 items-center gap-1">
                        <button
                          type="button"
                          onClick={() => void handleOpenAttachment(att)}
                          className="rounded border border-slate-200 px-2 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50"
                        >
                          {local ? 'Mở file' : 'Tải & Mở'}
                        </button>
                        {local && isTauriRuntime() && (
                          <button
                            type="button"
                            title="Mở thư mục"
                            onClick={() => void handleRevealAttachment(att)}
                            className="rounded border border-slate-200 p-1 text-slate-600 hover:bg-slate-50"
                          >
                            <FolderOpen className="h-3.5 w-3.5" />
                          </button>
                        )}
                        {canRemove && (
                          <button
                            type="button"
                            title="Xóa tệp báo cáo"
                            onClick={() => void handleDeleteAttachment(att)}
                            className="rounded border border-red-200 p-1 text-red-600 hover:bg-red-50"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-stone-200 px-5 py-3.5">
          {canFullEdit ? (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleDelete()}
              className="inline-flex items-center gap-1 rounded-lg border border-red-200 px-3 py-2 text-xs font-semibold text-red-600 hover:bg-red-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Xóa task
            </button>
          ) : (
            <span />
          )}

          {canUpdate && (
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {saving ? 'Đang lưu...' : 'Lưu cập nhật'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
