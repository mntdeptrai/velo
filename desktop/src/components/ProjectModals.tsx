import { useState, type FormEvent } from 'react';
import { Crown, Search, Trash2, UserPlus, X } from 'lucide-react';
import { api } from '../api/client';
import { useWorkspaceStore } from '../stores/workspace.store';
import { CustomSelect } from './CustomSelect';
import type {
  Project,
  ProjectRole,
  ProjectStage,
  ProjectStageLog,
  TaskAssigneeRole,
  TaskPriority,
} from '../types/domain';
import {
  formatDateTime,
  getInitials,
  PROJECT_STAGES,
  suggestNextProjectCode,
  TASK_PRIORITIES,
} from '../lib/workspace';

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
  const { projects, refreshProjects, selectProject } = useWorkspaceStore();
  const [code, setCode] = useState(project?.code ?? suggestNextProjectCode(projects));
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
        const finalCode = (code.trim() || suggestNextProjectCode(projects)).toUpperCase();
        const created = await api.createProject({
          code: finalCode,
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
          <h2 className="text-base font-bold text-slate-900">
            {project ? 'Cập nhật thông tin dự án' : 'Tạo dự án mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          {!project && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Mã dự án (tự sinh)
              </label>
              <input
                value={code}
                onChange={(e) => setCode(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm uppercase outline-none focus:border-slate-900"
              />
            </div>
          )}

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Tên dự án</label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Khách hàng</label>
              <input
                required
                value={clientName}
                onChange={(e) => setClientName(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Deadline tổng
              </label>
              <input
                type="date"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Mô tả</label>
            <textarea
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
            />
          </div>

          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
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
        <h2 className="text-base font-bold text-slate-900">Xác nhận chuyển giai đoạn</h2>
        <p className="mt-1 text-xs text-slate-600">
          {fromLabel} → <span className="font-bold text-slate-900">{toLabel}</span>
        </p>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">
              Ghi chú chuyển khâu (lưu vào lịch sử)
            </label>
            <textarea
              rows={3}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
            />
          </div>
          {error && (
            <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
          )}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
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
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRole, setSelectedRole] = useState<ProjectRole>('member');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const memberIds = new Set(project.members.map((m) => m.userId));
  const availableUsers = users.filter((u) => u.isActive && !memberIds.has(u.id));
  const q = searchQuery.trim().toLowerCase();
  const filteredAvailable = q
    ? availableUsers.filter((u) => u.fullName.toLowerCase().includes(q))
    : availableUsers;
  const allVisibleSelected =
    filteredAvailable.length > 0 &&
    filteredAvailable.every((u) => selectedUserIds.includes(u.id));

  const toggleUser = (userId: string) => {
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredAvailable.map((u) => u.id));
      setSelectedUserIds((prev) => prev.filter((id) => !visibleSet.has(id)));
    } else {
      setSelectedUserIds((prev) =>
        Array.from(new Set([...prev, ...filteredAvailable.map((u) => u.id)])),
      );
    }
  };

  const handleAdd = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedUserIds.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      await Promise.all(
        selectedUserIds.map((uid) => api.addProjectMember(project.id, uid, selectedRole)),
      );
      await refreshProjects();
      setSelectedUserIds([]);
      setSearchQuery('');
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
            <h2 className="text-base font-bold text-slate-900">
              Thành viên &amp; Project Lead ({project.members.length})
            </h2>
            <p className="text-xs text-slate-500">
              {canEdit
                ? 'Thêm/gỡ thành viên sẽ tự động đồng bộ vào phòng chat dự án'
                : 'Danh sách thành viên tham gia dự án (chỉ Boss được chỉnh sửa)'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {canEdit && (
          <form onSubmit={handleAdd} className="mt-4 space-y-2.5">
            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
              <input
                aria-label="Tìm nhân viên"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full rounded-full border border-slate-200 bg-slate-100 py-2 pr-4 pl-10 text-[13px] text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>

            <div className="max-h-56 overflow-y-auto py-1">
              {availableUsers.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400">
                  Tất cả nhân sự đã tham gia dự án.
                </div>
              ) : filteredAvailable.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400">
                  Không tìm thấy nhân viên phù hợp.
                </div>
              ) : (
                <div className="space-y-1">
                  {filteredAvailable.map((u) => {
                    const checked = selectedUserIds.includes(u.id);
                    return (
                      <label
                        key={u.id}
                        className={`flex cursor-pointer items-center gap-3 rounded-xl px-2.5 py-2 transition hover:bg-slate-100 ${
                          checked ? 'bg-indigo-50/70' : ''
                        }`}
                      >
                        <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[12px] font-semibold text-indigo-700">
                          {getInitials(u.fullName)}
                        </div>
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span className="truncate text-[14px] font-medium text-slate-900">
                            {u.fullName}
                          </span>
                          {u.systemRole === 'boss' && (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                              Boss
                            </span>
                          )}
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleUser(u.id)}
                          className="ml-auto h-4 w-4 shrink-0 rounded accent-indigo-600"
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              {filteredAvailable.length > 0 ? (
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  {allVisibleSelected
                    ? 'Bỏ chọn tất cả'
                    : `Chọn tất cả (${filteredAvailable.length})`}
                </button>
              ) : (
                <span />
              )}

              <div className="flex items-center gap-2">
                <CustomSelect
                  value={selectedRole}
                  onChange={(val) => setSelectedRole(val as ProjectRole)}
                  options={[
                    { value: 'member', label: 'Member' },
                    { value: 'lead', label: 'Project Lead' },
                  ]}
                  className="!w-32 !py-1.5"
                />
                <button
                  type="submit"
                  disabled={selectedUserIds.length === 0 || busy}
                  className="inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  {selectedUserIds.length > 0 ? `Thêm (${selectedUserIds.length})` : 'Thêm'}
                </button>
              </div>
            </div>
          </form>
        )}

        {error && (
          <div className="mt-3 rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{error}</div>
        )}

        <div className="mt-4 max-h-72 divide-y divide-slate-100 overflow-y-auto rounded-xl border border-slate-200">
          {project.members.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-400">Chưa có thành viên nào.</div>
          ) : (
            project.members.map((m) => (
              <div key={m.id} className="flex items-center justify-between px-3.5 py-2.5 text-xs">
                <div>
                  <div className="flex items-center gap-1.5 font-semibold text-slate-900">
                    <span>{m.user.fullName}</span>
                    {m.projectRole === 'lead' && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-blue-100 px-1.5 py-0.5 text-[10px] font-bold text-blue-700">
                        <Crown className="h-3 w-3" />
                        Lead
                      </span>
                    )}
                  </div>
                </div>

                {canEdit && (
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void handleToggleLead(m.userId, m.projectRole)}
                      className="rounded-md border border-slate-200 px-2 py-1 text-[11px] font-semibold text-slate-700 hover:bg-slate-100"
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
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/35">
      <div className="flex h-full w-full max-w-md flex-col border-l border-slate-200 bg-white">
        <div className="flex items-center justify-between border-b border-slate-200 px-5 py-4">
          <h2 className="text-sm font-bold text-slate-900">Lịch sử chuyển giai đoạn</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5">
          {logs.length === 0 ? (
            <div className="text-center text-xs text-slate-400">Chưa có lịch sử chuyển khâu.</div>
          ) : (
            <div className="space-y-4">
              {logs.map((log) => (
                <div key={log.id} className="rounded-xl border border-slate-200 bg-slate-50 p-3.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-900">
                      {log.fromStage ? `${log.fromStage} → ` : ''}
                      {log.toStage}
                    </span>
                    <span className="text-[11px] text-slate-500">
                      {formatDateTime(log.createdAt)}
                    </span>
                  </div>
                  <div className="mt-1 text-[11px] text-slate-600">
                    Thực hiện: {log.changedByUser?.fullName ?? log.changedBy}
                  </div>
                  {log.note && (
                    <p className="mt-2 rounded-lg bg-white p-2 text-xs text-slate-700">{log.note}</p>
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
  const [selectedUserIds, setSelectedUserIds] = useState<string[]>(() =>
    project.members.length === 1 ? [project.members[0].userId] : [],
  );
  const [assigneeSearch, setAssigneeSearch] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const normalizedAssigneeSearch = assigneeSearch.trim().toLowerCase();
  const filteredMembers = project.members.filter((m) => {
    if (!normalizedAssigneeSearch) return true;
    return m.user.fullName.toLowerCase().includes(normalizedAssigneeSearch);
  });

  const allVisibleSelected =
    filteredMembers.length > 0 &&
    filteredMembers.every((m) => selectedUserIds.includes(m.userId));

  const toggleAssignee = (userId: string) => {
    if (sourceMessageId) {
      setSelectedUserIds((prev) => (prev.includes(userId) ? [] : [userId]));
      return;
    }
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  const toggleSelectAllVisible = () => {
    if (allVisibleSelected) {
      const visibleSet = new Set(filteredMembers.map((m) => m.userId));
      setSelectedUserIds((prev) => prev.filter((id) => !visibleSet.has(id)));
      return;
    }
    setSelectedUserIds((prev) => {
      const next = new Set(prev);
      for (const m of filteredMembers) next.add(m.userId);
      return Array.from(next);
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (selectedUserIds.length === 0) {
      setError('Vui lòng chọn ít nhất 1 người thực hiện');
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
          ownerId: selectedUserIds[0],
        });
      } else {
        const assignees: { userId: string; role: TaskAssigneeRole }[] = selectedUserIds.map(
          (userId, idx) => ({
            userId,
            role: idx === 0 ? 'owner' : 'collaborator',
          }),
        );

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
          <h2 className="text-base font-bold text-slate-900">
            {sourceMessageId ? 'Giao tin nhắn thành Task lẻ' : 'Giao task lẻ mới'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-3.5">
          <div>
            <label className="mb-1 block text-xs font-semibold text-slate-600">Tên task</label>
            <input
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm outline-none focus:border-slate-900"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Thuộc giai đoạn
              </label>
              <CustomSelect
                value={stage}
                onChange={(val) => setStage(val as ProjectStage)}
                options={PROJECT_STAGES.map((s) => ({ value: s.key, label: s.label }))}
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Ưu tiên</label>
              <CustomSelect
                value={priority}
                onChange={(val) => setPriority(val as TaskPriority)}
                options={TASK_PRIORITIES.map((p) => ({ value: p.key, label: p.label }))}
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">
                Giờ ước tính (trọng số %)
              </label>
              <input
                type="number"
                min={0}
                step="0.5"
                value={estimateHours}
                onChange={(e) => setEstimateHours(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-slate-900"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Deadline</label>
              <input
                type="datetime-local"
                value={deadline}
                onChange={(e) => setDeadline(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-slate-900"
              />
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="text-xs font-semibold text-slate-600">
                Người thực hiện *
                {selectedUserIds.length > 0 && (
                  <span className="ml-1.5 font-medium text-indigo-600">
                    ({selectedUserIds.length})
                  </span>
                )}
              </label>
              {!sourceMessageId && filteredMembers.length > 0 && (
                <button
                  type="button"
                  onClick={toggleSelectAllVisible}
                  className="text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  {allVisibleSelected
                    ? 'Bỏ chọn tất cả'
                    : `Chọn tất cả (${filteredMembers.length})`}
                </button>
              )}
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-2.5 left-3.5 h-4 w-4 text-slate-400" />
              <input
                aria-label="Tìm người thực hiện"
                value={assigneeSearch}
                onChange={(e) => setAssigneeSearch(e.target.value)}
                className="w-full rounded-full border border-slate-200 bg-slate-100 py-2 pr-4 pl-10 text-[13px] text-slate-900 outline-none focus:border-indigo-500 focus:bg-white"
              />
            </div>

            <div className="max-h-44 overflow-y-auto rounded-xl border border-slate-200 p-1">
              {project.members.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400">
                  Dự án chưa có thành viên nào.
                </div>
              ) : filteredMembers.length === 0 ? (
                <div className="px-3 py-4 text-center text-xs text-slate-400">
                  Không tìm thấy thành viên phù hợp.
                </div>
              ) : (
                <div className="space-y-0.5">
                  {filteredMembers.map((m) => {
                    const checked = selectedUserIds.includes(m.userId);
                    return (
                      <label
                        key={m.userId}
                        className={`flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-1.5 transition hover:bg-slate-100 ${
                          checked ? 'bg-indigo-50/70' : ''
                        }`}
                      >
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-100 text-[11px] font-semibold text-indigo-700">
                          {getInitials(m.user.fullName)}
                        </div>
                        <div className="flex min-w-0 flex-1 items-center gap-2">
                          <span className="truncate text-[13px] font-medium text-slate-900">
                            {m.user.fullName}
                          </span>
                          {m.projectRole === 'lead' && (
                            <span className="rounded bg-amber-50 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700">
                              Lead
                            </span>
                          )}
                        </div>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleAssignee(m.userId)}
                          className="ml-auto h-4 w-4 shrink-0 rounded accent-indigo-600"
                        />
                      </label>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {!sourceMessageId && (
            <div>
              <label className="mb-1 block text-xs font-semibold text-slate-600">Mô tả</label>
              <textarea
                rows={2}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs outline-none focus:border-slate-900"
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
              className="rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100"
            >
              Hủy
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {submitting
                ? 'Đang giao...'
                : selectedUserIds.length > 0
                  ? `Giao task (${selectedUserIds.length})`
                  : 'Giao task'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
