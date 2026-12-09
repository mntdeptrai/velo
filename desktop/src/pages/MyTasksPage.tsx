import { useState } from 'react';
import { useWorkspaceStore } from '../stores/workspace.store';
import { formatShortDate, groupMyTasks, TASK_PRIORITIES } from '../lib/workspace';
import type { Task, TaskPriority } from '../types/domain';
import { TaskDrawer } from '../components/TaskDrawer';

export function MyTasksPage() {
  const { myTasks, projects, selectedTaskId, selectTask } = useWorkspaceStore();
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'all'>('all');

  const activeTask = selectedTaskId
    ? (myTasks.find((t) => t.id === selectedTaskId) ?? null)
    : null;

  const filtered =
    priorityFilter === 'all'
      ? myTasks
      : myTasks.filter((t) => t.priority === priorityFilter);

  const grouped = groupMyTasks(filtered);

  const sections: { key: string; title: string; items: Task[]; accent: string }[] = [
    { key: 'overdue', title: 'Quá hạn', items: grouped.overdue, accent: 'text-rose-700' },
    { key: 'today', title: 'Hôm nay', items: grouped.today, accent: 'text-amber-700' },
    { key: 'upcoming', title: 'Sắp tới', items: grouped.upcoming, accent: 'text-slate-800' },
    {
      key: 'noDeadline',
      title: 'Chưa có hạn chót',
      items: grouped.noDeadline,
      accent: 'text-slate-500',
    },
  ];

  const activeProject = activeTask
    ? (projects.find((p) => p.id === activeTask.projectId) ?? null)
    : null;

  return (
    <div className="h-full overflow-y-auto bg-slate-50 p-4 sm:p-6">
      <div className="mb-5 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-slate-900">Việc của tôi</h1>
          <p className="text-[14px] text-slate-500">
            Danh sách task được giao riêng, phân nhóm theo hạn chót và mức độ ưu tiên
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setPriorityFilter('all')}
            className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition ${
              priorityFilter === 'all'
                ? 'bg-indigo-600 text-white'
                : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
            }`}
          >
            Tất cả
          </button>
          {TASK_PRIORITIES.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => setPriorityFilter(p.key)}
              className={`rounded-lg px-3 py-1.5 text-[13px] font-medium transition ${
                priorityFilter === p.key
                  ? 'bg-indigo-600 text-white'
                  : 'border border-slate-200 bg-white text-slate-600 hover:bg-slate-100'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center text-[14px] text-slate-400">
          Không có task nào phù hợp bộ lọc hiện tại.
        </div>
      ) : (
        <div className="space-y-6">
          {sections
            .filter((sec) => sec.items.length > 0)
            .map((sec) => (
              <div key={sec.key}>
                <h2 className={`mb-2.5 text-[18px] font-semibold ${sec.accent}`}>
                  {sec.title} ({sec.items.length})
                </h2>
                <div className="space-y-2">
                  {sec.items.map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => selectTask(task.id)}
                      className="flex w-full flex-col gap-2 rounded-xl border border-slate-200/90 bg-white px-4 py-3 text-left shadow-xs transition hover:border-indigo-300 sm:flex-row sm:items-center sm:gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[14px] font-normal text-slate-900">
                          {task.title}
                        </div>
                        <div className="mt-0.5 text-[12px] text-slate-500">
                          {task.projectCode ? `${task.projectCode} · ` : ''}
                          Ưu tiên: {task.priority} · Hạn: {formatShortDate(task.deadline)}
                        </div>
                      </div>
                      <div className="flex items-center justify-between gap-3 sm:justify-end">
                        <span className="rounded-full border border-slate-200 bg-slate-50 px-2.5 py-0.5 text-[12px] font-medium text-slate-700">
                          {task.status}
                        </span>
                        <span className="w-12 text-right text-[13px] font-semibold text-indigo-700 tabular-nums">
                          {task.progressPercent}%
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              </div>
            ))}
        </div>
      )}

      {activeTask && (
        <TaskDrawer
          task={activeTask}
          project={activeProject}
          onClose={() => selectTask(null)}
        />
      )}
    </div>
  );
}
