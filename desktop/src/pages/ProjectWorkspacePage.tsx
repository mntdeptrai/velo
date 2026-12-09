import { useState } from 'react';
import {
  CheckSquare,
  Edit3,
  History,
  MessageSquare,
  Plus,
  Trash2,
  Users,
} from 'lucide-react';
import { api } from '../api/client';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import {
  canDeleteProject,
  canManageMembers,
  canManageProject,
  canManageTasks,
  canPinOrConvertMessage,
} from '../lib/permissions';
import { formatShortDate, PROJECT_STAGES } from '../lib/workspace';
import type { Message, ProjectStage, Task } from '../types/domain';
import { ProjectChatPane } from '../components/ProjectChatPane';
import {
  CreateTaskModal,
  MembersModal,
  ProjectFormModal,
  StageLogsDrawer,
  StageTransitionModal,
} from '../components/ProjectModals';
import { TaskDrawer } from '../components/TaskDrawer';

interface ProjectWorkspacePageProps {
  onOpenCreateProject: () => void;
}

const priorityBadge: Record<string, string> = {
  urgent: 'bg-rose-100 text-rose-700',
  high: 'bg-amber-100 text-amber-800',
  medium: 'bg-slate-100 text-slate-700',
  low: 'bg-slate-100 text-slate-500',
};

export function ProjectWorkspacePage({ onOpenCreateProject }: ProjectWorkspacePageProps) {
  const { user } = useAuthStore();
  const {
    projects,
    selectedProjectId,
    projectTasks,
    projectStageLogs,
    conversations,
    selectedTaskId,
    selectTask,
    refreshProjects,
  } = useWorkspaceStore();

  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [membersOpen, setMembersOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [stageTarget, setStageTarget] = useState<ProjectStage | null>(null);
  const [createTaskOpen, setCreateTaskOpen] = useState(false);
  const [convertMsg, setConvertMsg] = useState<Message | null>(null);
  const [stageFilter, setStageFilter] = useState<ProjectStage | 'all'>('all');
  const [mobilePane, setMobilePane] = useState<'tasks' | 'chat'>('tasks');
  const [actionError, setActionError] = useState<string | null>(null);

  const project = projects.find((p) => p.id === selectedProjectId) ?? null;

  if (!project) {
    return (
      <div className="flex h-full flex-col items-center justify-center bg-slate-50 p-8 text-center">
        <p className="text-[16px] font-semibold text-slate-700">Chưa chọn dự án nào</p>
        <p className="mt-1 text-[14px] text-slate-500">
          Chọn một dự án ở thanh bên trái hoặc tạo dự án mới (nếu bạn là Boss).
        </p>
        {canManageMembers(user) && (
          <button
            type="button"
            onClick={onOpenCreateProject}
            className="mt-4 inline-flex items-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-[14px] font-medium text-white hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Tạo dự án mới
          </button>
        )}
      </div>
    );
  }

  const tasks = projectTasks[project.id] ?? [];
  const logs = projectStageLogs[project.id] ?? [];
  const filteredTasks =
    stageFilter === 'all' ? tasks : tasks.filter((t) => t.stage === stageFilter);
  const selectedTask: Task | null = tasks.find((t) => t.id === selectedTaskId) ?? null;

  const projectConversation = conversations.find(
    (c) => c.type === 'project' && c.projectId === project.id,
  );
  const conversationId = projectConversation?.id ?? project.conversationId ?? null;

  const allowManage = canManageProject(user, project);
  const allowMembers = canManageMembers(user);
  const allowDelete = canDeleteProject(user);
  const allowTasks = canManageTasks(user, project);
  const allowChatAdmin = canPinOrConvertMessage(user, project);

  const currentStageIndex = PROJECT_STAGES.findIndex((s) => s.key === project.currentStage);

  const handleDeleteProject = async () => {
    if (!window.confirm(`Xóa dự án ${project.code} — ${project.name}?`)) return;
    setActionError(null);
    try {
      await api.deleteProject(project.id);
      await refreshProjects();
    } catch (err) {
      setActionError(err instanceof Error ? err.message : 'Không thể xóa dự án');
    }
  };

  return (
    <div className="flex h-full w-full flex-col overflow-hidden bg-slate-50 xl:flex-row">
      <div className="flex shrink-0 border-b border-slate-200 bg-white p-1.5 xl:hidden">
        <button
          type="button"
          onClick={() => setMobilePane('tasks')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[14px] font-medium transition ${
            mobilePane === 'tasks'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <CheckSquare className="h-4 w-4" />
          Công việc &amp; Tiến độ ({tasks.length})
        </button>
        <button
          type="button"
          onClick={() => setMobilePane('chat')}
          className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-2 text-[14px] font-medium transition ${
            mobilePane === 'chat'
              ? 'bg-indigo-600 text-white shadow-xs'
              : 'text-slate-600 hover:bg-slate-100'
          }`}
        >
          <MessageSquare className="h-4 w-4" />
          Chat Dự án
        </button>
      </div>

      <section
        className={`${
          mobilePane === 'tasks' ? 'flex' : 'hidden'
        } min-h-0 flex-1 flex-col border-slate-200 bg-slate-50 xl:flex xl:w-3/5 xl:border-r`}
      >
        <header className="shrink-0 border-b border-slate-200 bg-white px-4 py-4 sm:px-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-indigo-50 px-2 py-0.5 font-mono text-[12px] font-semibold text-indigo-700">
                  {project.code}
                </span>
                <h1 className="truncate text-[18px] font-semibold text-slate-900">
                  {project.name}
                </h1>
              </div>
              <div className="mt-1 text-[13px] text-slate-500">
                Khách hàng: {project.clientName} · Deadline: {formatShortDate(project.deadline)} ·
                Tiến độ: <strong className="text-indigo-700">{project.progressPercent}%</strong>
              </div>
            </div>

            <div className="flex flex-wrap shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={() => setLogsOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-100"
              >
                <History className="h-3.5 w-3.5" />
                Lịch sử
              </button>

              <button
                type="button"
                onClick={() => setMembersOpen(true)}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-[13px] font-medium text-slate-700 hover:bg-slate-100"
              >
                <Users className="h-3.5 w-3.5" />
                Thành viên ({project.members.length})
              </button>

              {allowManage && (
                <button
                  type="button"
                  title="Sửa thông tin dự án"
                  onClick={() => setEditProjectOpen(true)}
                  className="rounded-lg border border-slate-200 bg-white p-1.5 text-slate-600 hover:bg-slate-100"
                >
                  <Edit3 className="h-3.5 w-3.5" />
                </button>
              )}

              {allowDelete && (
                <button
                  type="button"
                  title="Xóa dự án"
                  onClick={() => void handleDeleteProject()}
                  className="rounded-lg border border-rose-200 bg-white p-1.5 text-rose-600 hover:bg-rose-50"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>

          {actionError && (
            <div className="mt-3 rounded-lg bg-rose-50 px-3 py-2 text-[13px] text-rose-700">
              {actionError}
            </div>
          )}

          <div className="mt-4 grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-6">
            {PROJECT_STAGES.map((stage, idx) => {
              const isCurrent = stage.key === project.currentStage;
              const isPassed = idx < currentStageIndex;
              return (
                <button
                  key={stage.key}
                  type="button"
                  disabled={!allowManage || isCurrent}
                  onClick={() => setStageTarget(stage.key)}
                  className={`rounded-lg border px-2 py-1.5 text-center text-[12px] font-semibold transition ${
                    isCurrent
                      ? 'border-indigo-600 bg-indigo-600 text-white shadow-xs'
                      : isPassed
                        ? 'border-emerald-200 bg-emerald-50 text-emerald-800 hover:border-emerald-400'
                        : 'border-slate-200 bg-slate-50 text-slate-600 hover:border-indigo-300'
                  } disabled:cursor-default`}
                >
                  {stage.short}
                </button>
              );
            })}
          </div>
        </header>

        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-200 bg-white px-4 py-2.5 sm:px-5">
          <div className="flex items-center gap-1 overflow-x-auto">
            <button
              type="button"
              onClick={() => setStageFilter('all')}
              className={`shrink-0 rounded-md px-2.5 py-1 text-[13px] font-medium ${
                stageFilter === 'all'
                  ? 'bg-indigo-600 text-white'
                  : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              Tất cả ({tasks.length})
            </button>
            {PROJECT_STAGES.map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setStageFilter(s.key)}
                className={`shrink-0 rounded-md px-2.5 py-1 text-[13px] font-medium ${
                  stageFilter === s.key
                    ? 'bg-indigo-600 text-white'
                    : 'text-slate-500 hover:bg-slate-100'
                }`}
              >
                {s.short}
              </button>
            ))}
          </div>

          {allowTasks && (
            <button
              type="button"
              onClick={() => setCreateTaskOpen(true)}
              className="inline-flex shrink-0 items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-[13px] font-medium text-white hover:bg-indigo-700"
            >
              <Plus className="h-3.5 w-3.5" />
              Giao task lẻ
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-4">
          {filteredTasks.length === 0 ? (
            <div className="rounded-xl border border-dashed border-slate-300 bg-white p-8 text-center text-[14px] text-slate-400">
              Chưa có task nào trong bộ lọc này.
            </div>
          ) : (
            <div className="space-y-2">
              {filteredTasks.map((task) => {
                const owner = task.assignees.find((a) => a.role === 'owner');
                return (
                  <button
                    key={task.id}
                    type="button"
                    onClick={() => selectTask(task.id)}
                    className="flex w-full flex-col gap-2 rounded-xl border border-slate-200/90 bg-white px-4 py-3 text-left shadow-xs transition hover:border-indigo-300 sm:flex-row sm:items-center sm:gap-3"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-[14px] font-normal text-slate-900">
                          {task.title}
                        </span>
                        <span
                          className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${priorityBadge[task.priority] ?? ''}`}
                        >
                          {task.priority}
                        </span>
                      </div>
                      <div className="mt-1 text-[12px] text-slate-500">
                        {owner ? owner.user.fullName : 'Chưa giao'} · {task.estimateHours}h · Hạn:{' '}
                        {formatShortDate(task.deadline)}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 sm:justify-end">
                      <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[12px] font-medium text-slate-700">
                        {task.status}
                      </span>

                      <div className="w-12 text-right text-[13px] font-semibold text-indigo-700 tabular-nums">
                        {task.progressPercent}%
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </section>

      <section
        className={`${
          mobilePane === 'chat' ? 'flex' : 'hidden'
        } min-h-0 flex-1 flex-col xl:flex xl:w-2/5 xl:flex-none`}
      >
        <ProjectChatPane
          conversationId={conversationId}
          title={`Chat Dự án — ${project.code}`}
          canPinAndConvert={allowChatAdmin}
          onConvertToTask={(msg) => setConvertMsg(msg)}
          onOpenTaskCard={(taskId) => selectTask(taskId)}
        />
      </section>

      {editProjectOpen && (
        <ProjectFormModal project={project} onClose={() => setEditProjectOpen(false)} />
      )}
      {membersOpen && (
        <MembersModal
          project={project}
          canEdit={allowMembers}
          onClose={() => setMembersOpen(false)}
        />
      )}
      {logsOpen && <StageLogsDrawer logs={logs} onClose={() => setLogsOpen(false)} />}
      {stageTarget && (
        <StageTransitionModal
          project={project}
          targetStage={stageTarget}
          onClose={() => setStageTarget(null)}
        />
      )}
      {createTaskOpen && (
        <CreateTaskModal project={project} onClose={() => setCreateTaskOpen(false)} />
      )}
      {convertMsg && (
        <CreateTaskModal
          project={project}
          initialTitle={convertMsg.content.slice(0, 80)}
          initialDescription={convertMsg.content}
          sourceMessageId={convertMsg.id}
          onClose={() => setConvertMsg(null)}
        />
      )}
      {selectedTask && (
        <TaskDrawer
          task={selectedTask}
          project={project}
          onClose={() => selectTask(null)}
        />
      )}
    </div>
  );
}
