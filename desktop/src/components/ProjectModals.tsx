import { useState, type FormEvent } from 'react';
import { Crown, Trash2, UserPlus, X } from 'lucide-react';
import { api } from '../api/client';
import { useWorkspaceStore } from '../stores/workspace.store';
import type {
  Project,
  ProjectRole,
  ProjectStage,
  ProjectStageLog,
  TaskAssigneeRole,
  TaskPriority,
} from '../types/domain';
import { formatDateTime, PROJECT_STAGES, TASK_PRIORITIES } from '../lib/workspace';

interface CreateProjectModalProps {
  project?: Project | null;
  onClose: () => void;
}

function toLocalDateInputValue(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function fromLocalDateInputValue(dateStr: string): string | null {
  if (!dateStr) return null;
  const parts = dateStr.split('-').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) return null;
  return new Date(parts[0], parts[1] - 1, parts[2], 23, 59, 59, 999).toISOString();
}

export function ProjectFormModal({ project, onClose }: CreateProjectModalProps) {
  const { refreshProjects, selectProject } = useWorkspaceStore();
  const [code, setCode] = useState(project?.code ?? '');
  const [name, setName] = useState(project?.name ?? '');
  const [clientName, setClientName] = useState(project?.clientName ?? '');
  const [description, setDescription] = useState(project?.description ?? '');
  const [deadline, setDeadline] = useState(toLocalDateInputValue(project?.deadline));
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const parsedDeadline = fromLocalDateInputValue(deadline);
      if (project) {
        await api.updateProject(project.id, {
          name: name.trim(),
          clientName: clientName.trim(),
          description: description.trim() || null,
          deadline: parsedDeadline,
        });
        await refreshProjects();
      } else {
        const created = await api.createProject({
          code: code.trim().toUpperCase(),
          name: name.trim(),
          clientName: clientName.trim(),
          description: description.trim() || undefined,
          deadline: parsedDeadline,
        });
        await refreshProjects();
        selectProject(created.id);
      }
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể lưu dự án');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-stone-900">
            {project ? 'Cập nhật thông tin dự án' : 'Tạo dự án mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {!project && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">
                Mã dự án (VD: PRJ-01)
              </label>
              <input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="PRJ-01"
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm uppercase outline-none focus:border-stone-900"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-600">Tên dự án</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">Khách hàng</label>
              <input
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">
                Deadline tổng
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-600">Mô tả</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-200 px-3.5 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Đang lưu...' : project ? 'Lưu thay đổi' : 'Tạo dự án'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface StageTransitionModalProps {
  project: Project;
  targetStage: ProjectStage;
  onClose: () => void;
}

export function StageTransitionModal({
  project,
  targetStage,
  onClose,
}: StageTransitionModalProps) {
  const { refreshProjects, loadProjectDetail } = useWorkspaceStore();
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fromLabel =
    PROJECT_STAGES.find((s) => s.key === project.currentStage)?.label ?? project.currentStage;
  const toLabel = PROJECT_STAGES.find((s) => s.key === targetStage)?.label ?? targetStage;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await api.updateProjectStage(project.id, targetStage, note.trim() || undefined);
      await refreshProjects();
      await loadProjectDetail(project.id);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể chuyển giai đoạn');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <div className="max-h-[90dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <h2 className="text-base font-bold text-stone-900">Xác nhận chuyển giai đoạn</h2>
        <p className="mt-1 text-xs text-stone-600">
          {fromLabel} → <span className="font-bold text-stone-900">{toLabel}</span>
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-600">
              Ghi chú chuyển khâu (lưu vào lịch sử)
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Ví dụ: Khách hàng đã duyệt báo giá, bắt đầu code..."
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </div>
          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-200 px-3.5 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Đang chuyển...' : 'Xác nhận chuyển'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}

interface MembersModalProps {
  project: Project;
  canEdit: boolean;
  onClose: () => void;
}

export function MembersModal({ project, canEdit, onClose }: MembersModalProps) {
  const { users, refreshProjects } = useWorkspaceStore();
  const [selectedUserId, setSelectedUserId] = useState('');
  const [selectedRole, setSelectedRole] = useState<ProjectRole>('member');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const memberIds = new Set(project.members.map((m) => m.userId));
  const availableUsers = users.filter((u) => u.isActive && !memberIds.has(u.id));

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedUserId) return;
    setBusy(true);
    setError(null);
    try {
      await api.addProjectMember(project.id, selectedUserId, selectedRole);
      await refreshProjects();
      setSelectedUserId('');
      setSelectedRole('member');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể thêm thành viên');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleLead = async (userId: string, currentRole: ProjectRole) => {
    setBusy(true);
    setError(null);
    try {
      await api.updateProjectMemberRole(
        project.id,
        userId,
        currentRole === 'lead' ? 'member' : 'lead',
      );
      await refreshProjects();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể cập nhật vai trò');
    } finally {
      setBusy(false);
    }
  };

  const handleRemove = async (userId: string) => {
    setBusy(true);
    setError(null);
    try {
      await api.removeProjectMember(project.id, userId);
      await refreshProjects();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể gỡ thành viên');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-stone-900">
              Thành viên &amp; Project Lead ({project.members.length})
            </h2>
            <p className="text-xs text-stone-500">
              {canEdit
                ? 'Thêm/gỡ thành viên sẽ tự động đồng bộ vào phòng chat dự án'
                : 'Danh sách thành viên tham gia dự án (chỉ Boss được chỉnh sửa)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {canEdit && (
          <form onSubmit={handleAdd} className="mt-4 flex gap-2">
            <select
              value={selectedUserId}
              onChange={(e) => setSelectedUserId(e.target.value)}
              className="min-w-0 flex-1 rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-stone-900"
            >
              <option value="">Chọn nhân viên để thêm...</option>
              {availableUsers.map((u) => (
                <option key={u.id} value={u.id}>
                  {u.fullName} ({u.email})
                </option>
              ))}
            </select>
            <select
              value={selectedRole}
              onChange={(e) => setSelectedRole(e.target.value as ProjectRole)}
              className="rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-stone-900"
            >
              <option value="member">Member</option>
              <option value="lead">Project Lead</option>
            </select>
            <button
              type="submit"
              disabled={!selectedUserId || busy}
              className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              <UserPlus className="h-3.5 w-3.5" />
              Thêm
            </button>
          </form>
        )}

        {error && (
          <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
        )}

        <div className="mt-4 max-h-72 divide-y divide-stone-100 overflow-y-auto rounded-xl border border-stone-200">
          {project.members.length === 0 ? (
            <div className="p-6 text-center text-xs text-stone-400">Chưa có thành viên nào.</div>
          ) : (
            project.members.map((m) => (
              <div key={m.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-stone-900">
                    <span>{m.user.fullName}</span>
                    {m.projectRole === 'lead' && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                        <Crown className="h-3 w-3" />
                        Lead
                      </span>
                    )}
                  </div>
                  <div className="text-[11px] text-stone-500">{m.user.email}</div>
                </div>

                {canEdit && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleLead(m.userId, m.projectRole)}
                      className="rounded-md border border-stone-200 px-2 py-1 text-[11px] font-semibold text-stone-700 hover:bg-stone-100"
                    >
                      {m.projectRole === 'lead' ? 'Hạ Member' : 'Phong Lead'}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      title="Gỡ khỏi dự án"
                      onClick={() => void handleRemove(m.userId)}
                      className="rounded-md border border-red-200 p-1 text-red-600 hover:bg-red-50"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                )}
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

interface StageLogsDrawerProps {
  logs: ProjectStageLog[];
  onClose: () => void;
}

export function StageLogsDrawer({ logs, onClose }: StageLogsDrawerProps) {
  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-stone-950/35">
      <div className="flex h-full w-full max-w-md flex-col border-l border-stone-200 bg-white">
        <div className="flex items-center justify-between border-b border-stone-200 px-5 py-4">
          <h2 className="text-sm font-bold text-stone-900">Lịch sử chuyển giai đoạn</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {logs.length === 0 ? (
            <div className="text-center text-xs text-stone-400">Chưa có lịch sử chuyển khâu.</div>
          ) : (
            <div className="space-y-4">
              {logs.map((log) => (
                <div key={log.id} className="rounded-xl border border-stone-200 bg-stone-50 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-stone-900">
                      {log.fromStage ? `${log.fromStage} → ` : ''}
                      {log.toStage}
                    </span>
                    <span className="text-[11px] text-stone-500">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-stone-600">
                    Thực hiện: {log.changedByUser?.fullName ?? log.changedBy}
                  </div>
                  {log.note && (
                    <p className="mt-2 rounded-lg bg-white p-2 text-xs text-stone-700">{log.note}</p>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

interface CreateTaskModalProps {
  project: Project;
  initialTitle?: string;
  initialDescription?: string;
  sourceMessageId?: string | null;
  onClose: () => void;
}

export function CreateTaskModal({
  project,
  initialTitle = '',
  initialDescription = '',
  sourceMessageId = null,
  onClose,
}: CreateTaskModalProps) {
  const { loadProjectDetail, refreshProjects, loadMyTasks } = useWorkspaceStore();
  const [title, setTitle] = useState(initialTitle);
  const [description, setDescription] = useState(initialDescription);
  const [stage, setStage] = useState<ProjectStage>(project.currentStage);
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [estimateHours, setEstimateHours] = useState('4');
  const [deadline, setDeadline] = useState('');
  const [ownerId, setOwnerId] = useState(project.members[0]?.userId ?? '');
  const [collaboratorId, setCollaboratorId] = useState('');
  const [reviewerId, setReviewerId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!ownerId) {
      setError('Vui lòng chọn người chịu trách nhiệm chính (Owner)');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const hours = Math.max(0, Number(estimateHours) || 0);
      const isoDeadline = deadline ? new Date(deadline).toISOString() : null;

      if (sourceMessageId) {
        await api.convertMessageToTask(sourceMessageId, {
          stage,
          title: title.trim(),
          priority,
          estimateHours: hours,
          deadline: isoDeadline,
          ownerId,
        });
      } else {
        const assignees: { userId: string; role: TaskAssigneeRole }[] = [
          { userId: ownerId, role: 'owner' },
        ];
        if (collaboratorId) assignees.push({ userId: collaboratorId, role: 'collaborator' });
        if (reviewerId) assignees.push({ userId: reviewerId, role: 'reviewer' });

        await api.createTask(project.id, {
          stage,
          title: title.trim(),
          description: description.trim() || undefined,
          priority,
          estimateHours: hours,
          deadline: isoDeadline,
          assignees,
        });
      }

      await Promise.all([refreshProjects(), loadProjectDetail(project.id), loadMyTasks()]);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Không thể tạo task');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/40 p-4">
      <div className="max-h-[90dvh] w-full max-w-lg overflow-y-auto rounded-2xl border border-slate-200 bg-white p-6 shadow-xl">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-stone-900">
            {sourceMessageId ? 'Giao tin nhắn thành Task lẻ' : 'Giao task lẻ mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-stone-400 hover:bg-stone-100 hover:text-stone-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-stone-600">Tên task</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ví dụ: Code API thanh toán"
              className="w-full rounded-lg border border-stone-300 px-3 py-2 text-sm outline-none focus:border-stone-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">
                Thuộc giai đoạn
              </label>
              <select
                value={stage}
                onChange={(e) => setStage(e.target.value as ProjectStage)}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-stone-900"
              >
                {PROJECT_STAGES.map((s) => (
                  <option key={s.key} value={s.key}>
                    {s.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">Ưu tiên</label>
              <select
                value={priority}
                onChange={(e) => setPriority(e.target.value as TaskPriority)}
                className="w-full rounded-lg border border-stone-300 bg-white px-2.5 py-2 text-xs outline-none focus:border-stone-900"
              >
                {TASK_PRIORITIES.map((p) => (
                  <option key={p.key} value={p.key}>
                    {p.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">
                Giờ ước tính (trọng số %)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={estimateHours}
                onChange={(e) => setEstimateHours(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs outline-none focus:border-stone-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">Deadline</label>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs outline-none focus:border-stone-900"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">Owner *</label>
              <select
                required
                value={ownerId}
                onChange={(e) => setOwnerId(e.target.value)}
                className="w-full rounded-lg border border-stone-300 bg-white px-2 py-2 text-xs outline-none focus:border-stone-900"
              >
                <option value="">Chọn...</option>
                {project.members.map((m) => (
                  <option key={m.userId} value={m.userId}>
                    {m.user.fullName}
                  </option>
                ))}
              </select>
            </div>
            {!sourceMessageId && (
              <>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    Collaborator
                  </label>
                  <select
                    value={collaboratorId}
                    onChange={(e) => setCollaboratorId(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-2 py-2 text-xs outline-none focus:border-stone-900"
                  >
                    <option value="">Không</option>
                    {project.members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.user.fullName}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-xs font-semibold text-stone-600">
                    Reviewer
                  </label>
                  <select
                    value={reviewerId}
                    onChange={(e) => setReviewerId(e.target.value)}
                    className="w-full rounded-lg border border-stone-300 bg-white px-2 py-2 text-xs outline-none focus:border-stone-900"
                  >
                    <option value="">Không</option>
                    {project.members.map((m) => (
                      <option key={m.userId} value={m.userId}>
                        {m.user.fullName}
                      </option>
                    ))}
                  </select>
                </div>
              </>
            )}
          </div>

          {!sourceMessageId && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-stone-600">Mô tả</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-stone-300 px-3 py-2 text-xs outline-none focus:border-stone-900"
              />
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-stone-200 px-3.5 py-2 text-xs font-semibold text-stone-600 hover:bg-stone-100"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting ? 'Đang giao...' : 'Giao task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
