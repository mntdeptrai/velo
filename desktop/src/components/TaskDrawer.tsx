import { useEffect, useState } from 'react';
import { Trash2, X } from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { canManageTasks, canUpdateTaskProgress } from '../lib/permissions';
import {
  formatDateTime,
  PROJECT_STAGES,
  TASK_PRIORITIES,
  TASK_STATUSES,
} from '../lib/workspace';
import type { Project, Task, TaskPriority, TaskStatus } from '../types/domain';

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

  const [title, setTitle] = useState(task.title);
  const [description, setDescription] = useState(task.description ?? '');
  const [priority, setPriority] = useState<TaskPriority>(task.priority);
  const [status, setStatus] = useState<TaskStatus>(task.status);
  const [progressPercent, setProgressPercent] = useState(task.progressPercent);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setTitle(task.title);
    setDescription(task.description ?? '');
    setPriority(task.priority);
    setStatus(task.status);
    setProgressPercent(task.progressPercent);
    setError(null);
  }, [task]);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    try {
      await api.updateTask(task.id, {
        ...(canFullEdit ? { title: title.trim(), description: description.trim() || null, priority } : {}),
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
