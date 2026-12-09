import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FolderKanban,
  ListChecks,
  Plus,
  Search,
} from 'lucide-react';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { isBoss } from '../lib/permissions';
import { formatShortDate, getDeadlineHealth, getInitials, PROJECT_STAGES } from '../lib/workspace';

interface DashboardPageProps {
  onOpenCreateProject: () => void;
}

type MemberFilter = 'all' | 'overdue' | 'incomplete';

export function DashboardPage({ onOpenCreateProject }: DashboardPageProps) {
  const { user } = useAuthStore();
  const { projects, analytics, refreshAnalytics, selectProject } = useWorkspaceStore();
  const [memberFilter, setMemberFilter] = useState<MemberFilter>('all');
  const [memberSearch, setMemberSearch] = useState('');

  const bossUser = isBoss(user);

  useEffect(() => {
    void refreshAnalytics();
  }, [refreshAnalytics]);

  const summary = analytics?.summary ?? {
    totalProjects: projects.length,
    overdueProjects: projects.filter(
      (p) => getDeadlineHealth(p.deadline, p.currentStage === 'completed') === 'overdue',
    ).length,
    dueSoonProjects: projects.filter(
      (p) => getDeadlineHealth(p.deadline, p.currentStage === 'completed') === 'due_soon',
    ).length,
    completedProjects: projects.filter((p) => p.currentStage === 'completed').length,
    totalTasks: 0,
    completedTasks: 0,
    incompleteTasks: 0,
    overdueTasks: 0,
    completionRate: 0,
  };

  const memberStats = analytics?.memberStats ?? [];
  const personalStat = memberStats[0] ?? {
    userId: user?.id ?? '',
    fullName: user?.fullName ?? '',
    email: user?.email ?? '',
    systemRole: user?.systemRole ?? 'staff',
    totalTasks: summary.totalTasks,
    completedTasks: summary.completedTasks,
    incompleteTasks: summary.incompleteTasks,
    overdueTasks: summary.overdueTasks,
    completionRate: summary.completionRate,
  };

  const q = memberSearch.trim().toLowerCase();
  const filteredMembers = memberStats.filter((m) => {
    if (memberFilter === 'overdue' && m.overdueTasks === 0) return false;
    if (memberFilter === 'incomplete' && m.incompleteTasks === 0) return false;
    if (q && !`${m.fullName} ${m.email}`.toLowerCase().includes(q)) return false;
    return true;
  });

  const personalOnTimeOpen = Math.max(
    0,
    personalStat.incompleteTasks - personalStat.overdueTasks,
  );
  const personalDonePct =
    personalStat.totalTasks > 0 ? (personalStat.completedTasks / personalStat.totalTasks) * 100 : 0;
  const personalOpenPct =
    personalStat.totalTasks > 0 ? (personalOnTimeOpen / personalStat.totalTasks) * 100 : 0;
  const personalOverduePct =
    personalStat.totalTasks > 0 ? (personalStat.overdueTasks / personalStat.totalTasks) * 100 : 0;

  return (
    <div className="h-full overflow-y-auto bg-slate-50 p-4 sm:p-6">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-slate-900">
            {bossUser ? 'Dashboard Tổng quan & Thống kê' : 'Thống kê công việc của tôi'}
          </h1>
          <p className="mt-0.5 text-[14px] font-normal text-slate-500">
            {bossUser
              ? 'Theo dõi tiến độ dự án và hiệu suất hoàn thành công việc theo từng nhân sự'
              : 'Tổng hợp tiến độ dự án tham gia và các công việc được giao cho bạn'}
          </p>
        </div>
        {bossUser && (
          <button
            type="button"
            onClick={onOpenCreateProject}
            className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-[14px] font-medium text-white shadow-xs transition hover:bg-indigo-700"
          >
            <Plus className="h-4 w-4" />
            Tạo dự án mới
          </button>
        )}
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
        <div className="rounded-xl border border-slate-200/90 border-t-2 border-t-indigo-600 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-[13px] font-medium text-slate-500">
            <span>{bossUser ? 'Tổng dự án' : 'Dự án tham gia'}</span>
            <FolderKanban className="h-4 w-4 text-indigo-600" />
          </div>
          <div className="mt-2 text-[28px] leading-tight font-bold text-slate-900 tabular-nums">
            {summary.totalProjects}
          </div>
          <div className="mt-1 text-[12px] text-slate-500">
            {summary.completedProjects} đã xong · {summary.dueSoonProjects} sắp hạn
          </div>
        </div>

        <div className="rounded-xl border border-slate-200/90 border-t-2 border-t-slate-500 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-[13px] font-medium text-slate-500">
            <span>{bossUser ? 'Tổng công việc' : 'Việc của tôi'}</span>
            <ListChecks className="h-4 w-4 text-slate-500" />
          </div>
          <div className="mt-2 text-[28px] leading-tight font-bold text-slate-900 tabular-nums">
            {summary.totalTasks}
          </div>
          <div className="mt-1 text-[12px] text-slate-500">
            Tỉ lệ hoàn thành {summary.completionRate}%
          </div>
        </div>

        <div className="rounded-xl border border-emerald-200 border-t-2 border-t-emerald-600 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-[13px] font-medium text-emerald-700">
            <span>Đã hoàn thành</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-2 text-[28px] leading-tight font-bold text-emerald-700 tabular-nums">
            {summary.completedTasks}
          </div>
          <div className="mt-1 text-[12px] text-emerald-600">Task trạng thái Done</div>
        </div>

        <div className="rounded-xl border border-amber-200 border-t-2 border-t-amber-500 bg-white p-4 shadow-xs">
          <div className="flex items-center justify-between text-[13px] font-medium text-amber-800">
            <span>Chưa hoàn thành</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <div className="mt-2 text-[28px] leading-tight font-bold text-amber-700 tabular-nums">
            {summary.incompleteTasks}
          </div>
          <div className="mt-1 text-[12px] text-amber-600">To Do · Doing · Review</div>
        </div>

        <div className="rounded-xl border border-rose-200 border-t-2 border-t-rose-600 bg-white p-4 shadow-xs sm:col-span-2 lg:col-span-1">
          <div className="flex items-center justify-between text-[13px] font-medium text-rose-700">
            <span>Trễ hạn</span>
            <AlertTriangle className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-2 text-[28px] leading-tight font-bold text-rose-700 tabular-nums">
            {summary.overdueTasks}
          </div>
          <div className="mt-1 text-[12px] text-rose-600">
            {summary.overdueProjects} dự án quá hạn
          </div>
        </div>
      </div>

      <div className="mb-6 rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-5">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-[18px] font-semibold text-slate-900">Phân bổ theo 6 giai đoạn</h2>
          <span className="text-[13px] font-medium text-indigo-700 tabular-nums">
            {bossUser
              ? `Hoàn thành task toàn công ty: ${summary.completionRate}%`
              : `Tỉ lệ hoàn thành của bạn: ${summary.completionRate}%`}
          </span>
        </div>
        <div className="mb-4 h-2 w-full overflow-hidden rounded-full bg-slate-100">
          <div
            className="h-full rounded-full bg-indigo-600 transition-all"
            style={{ width: `${summary.completionRate}%` }}
          />
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {PROJECT_STAGES.map((stage) => {
            const count =
              analytics?.stageBreakdown.find((s) => s.stage === stage.key)?.count ??
              projects.filter((p) => p.currentStage === stage.key).length;
            return (
              <div
                key={stage.key}
                className="rounded-lg border border-slate-200 bg-slate-50/80 p-3 text-center"
              >
                <div className="text-[24px] leading-tight font-bold text-slate-900 tabular-nums">
                  {count}
                </div>
                <div className="mt-0.5 text-[13px] font-medium text-slate-600">{stage.short}</div>
              </div>
            );
          })}
        </div>
      </div>

      {bossUser ? (
        <div className="mb-6 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 sm:px-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-[18px] font-semibold text-slate-900">
                Thống kê công việc theo từng nhân sự ({filteredMembers.length})
              </h2>
              <p className="text-[13px] font-normal text-slate-500">
                Tổng hợp việc đã hoàn thành, chưa hoàn thành và trễ hạn của từng thành viên
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-lg border border-slate-200 bg-slate-50 p-0.5">
                {(
                  [
                    { key: 'all', label: 'Tất cả' },
                    { key: 'overdue', label: 'Có trễ hạn' },
                    { key: 'incomplete', label: 'Đang còn việc' },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    onClick={() => setMemberFilter(tab.key)}
                    className={`rounded-md px-2.5 py-1 text-[13px] font-medium transition ${
                      memberFilter === tab.key
                        ? 'bg-indigo-600 text-white'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="relative flex-1 sm:flex-initial">
                <Search className="pointer-events-none absolute top-2.5 left-2.5 h-3.5 w-3.5 text-slate-400" />
                <input
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
                  placeholder="Tìm nhân sự..."
                  className="w-full rounded-lg border border-slate-200 bg-white py-1.5 pr-3 pl-8 text-[13px] text-slate-900 outline-none focus:border-indigo-600 sm:w-44"
                />
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-[14px] font-normal">
              <thead className="border-b border-slate-200 bg-slate-50 text-[12px] font-semibold uppercase tracking-wider text-slate-500">
                <tr>
                  <th className="px-5 py-3">Nhân sự</th>
                  <th className="px-4 py-3 text-right">Tổng việc</th>
                  <th className="px-4 py-3 text-right text-emerald-700">Đã hoàn thành</th>
                  <th className="px-4 py-3 text-right text-amber-800">Chưa hoàn thành</th>
                  <th className="px-4 py-3 text-right text-rose-700">Trễ hạn</th>
                  <th className="w-56 px-5 py-3">Tỉ lệ &amp; Phân bổ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredMembers.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-5 py-8 text-center text-[14px] text-slate-400">
                      Không có nhân sự phù hợp bộ lọc.
                    </td>
                  </tr>
                ) : (
                  filteredMembers.map((m) => {
                    const onTimeOpen = Math.max(0, m.incompleteTasks - m.overdueTasks);
                    const donePct = m.totalTasks > 0 ? (m.completedTasks / m.totalTasks) * 100 : 0;
                    const openPct = m.totalTasks > 0 ? (onTimeOpen / m.totalTasks) * 100 : 0;
                    const overduePct = m.totalTasks > 0 ? (m.overdueTasks / m.totalTasks) * 100 : 0;

                    return (
                      <tr key={m.userId} className="hover:bg-slate-50">
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-[12px] font-semibold text-indigo-700">
                              {getInitials(m.fullName)}
                            </div>
                            <div className="min-w-0">
                              <div className="truncate font-medium text-slate-900">{m.fullName}</div>
                              <div className="truncate text-[12px] text-slate-500">{m.email}</div>
                            </div>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right font-medium text-slate-900 tabular-nums">
                          {m.totalTasks}
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <span className="inline-block min-w-8 rounded-md bg-emerald-50 px-2 py-0.5 font-medium text-emerald-700">
                            {m.completedTasks}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <span className="inline-block min-w-8 rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-800">
                            {m.incompleteTasks}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          <span
                            className={`inline-block min-w-8 rounded-md px-2 py-0.5 font-medium ${
                              m.overdueTasks > 0
                                ? 'bg-rose-100 text-rose-700'
                                : 'bg-slate-100 text-slate-500'
                            }`}
                          >
                            {m.overdueTasks}
                          </span>
                        </td>
                        <td className="px-5 py-3">
                          <div className="flex items-center gap-2.5">
                            <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-slate-100">
                              <div className="bg-emerald-500" style={{ width: `${donePct}%` }} />
                              <div className="bg-amber-400" style={{ width: `${openPct}%` }} />
                              <div className="bg-rose-500" style={{ width: `${overduePct}%` }} />
                            </div>
                            <span className="w-10 text-right text-[13px] font-medium text-slate-700 tabular-nums">
                              {m.completionRate}%
                            </span>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="mb-6 rounded-xl border border-slate-200/90 bg-white p-4 shadow-xs sm:p-5">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-[18px] font-semibold text-slate-900">
                Hiệu suất cá nhân — {personalStat.fullName}
              </h2>
              <p className="text-[13px] text-slate-500">
                {personalStat.completedTasks} đã xong · {personalStat.incompleteTasks} chưa hoàn
                thành · {personalStat.overdueTasks} trễ hạn
              </p>
            </div>
            <div className="text-[24px] font-bold text-indigo-700 tabular-nums">
              {personalStat.completionRate}%
            </div>
          </div>

          <div className="mt-4 flex h-2.5 w-full overflow-hidden rounded-full bg-slate-100">
            <div className="bg-emerald-500" style={{ width: `${personalDonePct}%` }} />
            <div className="bg-amber-400" style={{ width: `${personalOpenPct}%` }} />
            <div className="bg-rose-500" style={{ width: `${personalOverduePct}%` }} />
          </div>
        </div>
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-xs">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-[18px] font-semibold text-slate-900">
            {bossUser ? `Danh sách Dự án (${projects.length})` : `Dự án của tôi (${projects.length})`}
          </h2>
        </div>
        {projects.length === 0 ? (
          <div className="p-8 text-center text-[14px] text-slate-400">
            {bossUser
              ? 'Chưa có dự án nào. Bấm "Tạo dự án mới" để bắt đầu.'
              : 'Bạn chưa được thêm vào dự án nào.'}
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {projects.map((project) => {
              const health = getDeadlineHealth(
                project.deadline,
                project.currentStage === 'completed',
              );
              const stageLabel =
                PROJECT_STAGES.find((s) => s.key === project.currentStage)?.label ??
                project.currentStage;
              return (
                <button
                  key={project.id}
                  type="button"
                  onClick={() => selectProject(project.id)}
                  className="flex w-full flex-col gap-3 px-5 py-3.5 text-left text-[14px] font-normal transition hover:bg-indigo-50/40 sm:flex-row sm:items-center sm:gap-4"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="rounded bg-indigo-50 px-1.5 py-0.5 font-mono text-[12px] font-medium text-indigo-700">
                        {project.code}
                      </span>
                      <span className="truncate font-medium text-slate-900">{project.name}</span>
                      {health === 'overdue' && (
                        <span className="rounded bg-rose-100 px-1.5 py-0.5 text-[11px] font-semibold text-rose-700">
                          Quá hạn
                        </span>
                      )}
                      {health === 'due_soon' && (
                        <span className="rounded bg-amber-100 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800">
                          Sắp hạn
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 text-[13px] text-slate-500">
                      Khách hàng: {project.clientName} · {project.members.length} thành viên
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-3 sm:shrink-0">
                    <span className="rounded-full border border-slate-200 bg-slate-50 px-3 py-1 text-[13px] font-medium text-slate-700">
                      {stageLabel}
                    </span>

                    <div className="w-28 sm:w-32">
                      <div className="mb-1 flex justify-between text-[12px] font-medium text-slate-600 tabular-nums">
                        <span>Tiến độ</span>
                        <span>{project.progressPercent}%</span>
                      </div>
                      <div className="h-1.5 overflow-hidden rounded-full bg-slate-200">
                        <div
                          className="h-full bg-indigo-600"
                          style={{ width: `${project.progressPercent}%` }}
                        />
                      </div>
                    </div>

                    <div className="w-24 text-right text-[13px] text-slate-500 tabular-nums">
                      {formatShortDate(project.deadline)}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
