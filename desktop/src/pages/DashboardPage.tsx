import { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  ClipboardCheck,
  ClipboardList,
  FolderKanban,
  Headphones,
  ListChecks,
  Plus,
  Search,
} from 'lucide-react';
import { useAuthStore } from '../stores/auth.store';
import { useWorkspaceStore } from '../stores/workspace.store';
import { isBoss } from '../lib/permissions';
import {
  formatShortDate,
  getDeadlineHealth,
  getInitials,
  PROJECT_STAGES,
  sortProjectsByActivity,
} from '../lib/workspace';

interface DashboardPageProps {
  onOpenCreateProject: () => void;
}

type MemberFilter = 'all' | 'overdue' | 'incomplete';

const WEEKDAY_SHORT = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'];

function formatDayShort(dateKey: string): { weekday: string; dayMonth: string } {
  const [y, m, d] = dateKey.split('-').map(Number);
  if (!y || !m || !d) return { weekday: '', dayMonth: dateKey };
  const dt = new Date(Date.UTC(y, m - 1, d));
  return {
    weekday: WEEKDAY_SHORT[dt.getUTCDay()] ?? '',
    dayMonth: `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}`,
  };
}

function ProgressDonut({
  percent,
  label,
}: {
  percent: number;
  label: string;
}) {
  const clamped = Math.max(0, Math.min(100, percent));
  const r = 34;
  const c = 2 * Math.PI * r;
  const offset = c - (clamped / 100) * c;

  return (
    <div className="relative flex h-24 w-24 shrink-0 items-center justify-center">
      <svg className="h-24 w-24 -rotate-90" viewBox="0 0 84 84">
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke="#e2e8f0"
          strokeWidth="8"
        />
        <circle
          cx="42"
          cy="42"
          r={r}
          fill="none"
          stroke="#4f46e5"
          strokeWidth="8"
          strokeLinecap="round"
          strokeDasharray={c}
          strokeDashoffset={offset}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[18px] font-bold text-slate-900 tabular-nums">{clamped}%</span>
        <span className="text-[10px] font-medium text-slate-500">{label}</span>
      </div>
    </div>
  );
}

export function DashboardPage({ onOpenCreateProject }: DashboardPageProps) {
  const { user } = useAuthStore();
  const {
    projects,
    tickets,
    conversations,
    analytics,
    refreshAnalytics,
    selectProject,
    setActiveNav,
  } = useWorkspaceStore();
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

  const ticketStats = analytics?.tickets ?? {
    total: tickets.length,
    open: tickets.filter((t) => t.status === 'open').length,
    inProgress: tickets.filter((t) => t.status === 'in_progress').length,
    closed: tickets.filter((t) => t.status === 'closed').length,
    overdue: tickets.filter(
      (t) => getDeadlineHealth(t.deadline, t.status === 'closed') === 'overdue',
    ).length,
  };

  const dailyStats = analytics?.dailyReports;
  const activeTicketCount = ticketStats.open + ticketStats.inProgress;
  const ticketCloseRate =
    ticketStats.total > 0 ? Math.round((ticketStats.closed / ticketStats.total) * 100) : 0;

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
    if (q && !m.fullName.toLowerCase().includes(q)) return false;
    return true;
  });

  const maxStageCount = Math.max(
    1,
    ...PROJECT_STAGES.map(
      (stage) =>
        analytics?.stageBreakdown.find((s) => s.stage === stage.key)?.count ??
        projects.filter((p) => p.currentStage === stage.key).length,
    ),
  );

  return (
    <div className="h-full overflow-y-auto bg-slate-50 p-4 sm:p-6">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-[20px] font-semibold tracking-tight text-slate-900">
            {bossUser ? 'Dashboard Tổng quan & Thống kê' : 'Thống kê công việc của tôi'}
          </h1>
          <p className="mt-0.5 text-[14px] font-normal text-slate-500">
            {bossUser
              ? 'Theo dõi dự án, báo cáo hằng ngày, ticket hỗ trợ khách hàng và hiệu suất đội ngũ'
              : 'Tổng hợp tiến độ dự án, báo cáo hằng ngày và ticket hỗ trợ được giao cho bạn'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {bossUser ? (
            <>
              <button
                type="button"
                onClick={() => setActiveNav('tickets')}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-slate-700 shadow-sm transition hover:border-indigo-300 hover:text-indigo-700"
              >
                <Headphones className="h-4 w-4 text-indigo-600" />
                Ticket hỗ trợ
              </button>
              <button
                type="button"
                onClick={onOpenCreateProject}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg bg-indigo-600 px-4 py-2 text-[13px] font-medium text-white shadow-sm transition hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Tạo dự án mới
              </button>
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={() => setActiveNav('tickets')}
                className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-[13px] font-medium text-slate-700 shadow-sm transition hover:border-indigo-300 hover:text-indigo-700"
              >
                <Headphones className="h-4 w-4 text-indigo-600" />
                Ticket hỗ trợ {activeTicketCount > 0 ? `(${activeTicketCount})` : ''}
              </button>
              <button
                type="button"
                onClick={() => setActiveNav('daily-reports')}
                className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-[13px] font-medium text-white shadow-sm transition ${
                  dailyStats?.mySubmittedToday
                    ? 'bg-emerald-600 hover:bg-emerald-700'
                    : 'bg-indigo-600 hover:bg-indigo-700'
                }`}
              >
                <ClipboardList className="h-4 w-4" />
                {dailyStats?.mySubmittedToday ? 'Xem báo cáo hôm nay' : 'Nộp báo cáo hôm nay'}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <button
          type="button"
          onClick={() => setActiveNav('projects')}
          className="rounded-xl border border-slate-200/90 border-t-2 border-t-indigo-600 bg-white p-4 text-left shadow-sm transition hover:border-indigo-300"
        >
          <div className="flex items-center justify-between text-[13px] font-medium text-slate-500">
            <span>{bossUser ? 'Tổng dự án' : 'Dự án tham gia'}</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
              <FolderKanban className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-[28px] leading-tight font-bold text-slate-900 tabular-nums">
              {summary.totalProjects}
            </span>
            <span className="text-xs font-medium text-emerald-700 tabular-nums">
              {summary.completedProjects} hoàn thành
            </span>
          </div>
          <div className="mt-2 text-[12px] text-slate-500">
            {summary.overdueProjects > 0 ? (
              <span className="font-medium text-rose-600">{summary.overdueProjects} dự án trễ hạn</span>
            ) : (
              'Đang đúng tiến độ'
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('my-tasks')}
          className="rounded-xl border border-slate-200/90 border-t-2 border-t-emerald-600 bg-white p-4 text-left shadow-sm transition hover:border-emerald-300"
        >
          <div className="flex items-center justify-between text-[13px] font-medium text-slate-500">
            <span>{bossUser ? 'Công việc dự án' : 'Việc của tôi'}</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-emerald-50 text-emerald-600">
              <ListChecks className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-[28px] leading-tight font-bold text-slate-900 tabular-nums">
              {summary.completedTasks}/{summary.totalTasks}
            </span>
            <span className="text-xs font-semibold text-emerald-700 tabular-nums">
              {summary.completionRate}%
            </span>
          </div>
          <div className="mt-2 flex items-center gap-2 text-[12px] text-slate-500">
            <span>{summary.incompleteTasks} chưa xong</span>
            {summary.overdueTasks > 0 && (
              <span className="font-semibold text-rose-600">· {summary.overdueTasks} trễ hạn</span>
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('tickets')}
          className="rounded-xl border border-slate-200/90 border-t-2 border-t-amber-500 bg-white p-4 text-left shadow-sm transition hover:border-amber-300"
        >
          <div className="flex items-center justify-between text-[13px] font-medium text-slate-500">
            <span>Ticket hỗ trợ</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-50 text-amber-600">
              <Headphones className="h-4 w-4" />
            </div>
          </div>
          <div className="mt-2 flex items-baseline justify-between">
            <span className="text-[28px] leading-tight font-bold text-slate-900 tabular-nums">
              {activeTicketCount}
            </span>
            <span className="text-xs font-medium text-emerald-700 tabular-nums">
              {ticketStats.closed} đã đóng
            </span>
          </div>
          <div className="mt-2 text-[12px] text-slate-500">
            {ticketStats.overdue > 0 ? (
              <span className="font-semibold text-rose-600">
                {ticketStats.overdue} ticket quá hạn
              </span>
            ) : activeTicketCount > 0 ? (
              `${ticketStats.open} mới giao · ${ticketStats.inProgress} đang xử lý`
            ) : (
              'Không có ticket tồn đọng'
            )}
          </div>
        </button>

        <button
          type="button"
          onClick={() => setActiveNav('daily-reports')}
          className="rounded-xl border border-slate-200/90 border-t-2 border-t-sky-500 bg-white p-4 text-left shadow-sm transition hover:border-sky-300"
        >
          <div className="flex items-center justify-between text-[13px] font-medium text-slate-500">
            <span>Báo cáo hôm nay</span>
            <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-sky-50 text-sky-600">
              <ClipboardCheck className="h-4 w-4" />
            </div>
          </div>
          {bossUser && dailyStats?.teamToday ? (
            <>
              <div className="mt-2 flex items-baseline justify-between">
                <span className="text-[28px] leading-tight font-bold text-slate-900 tabular-nums">
                  {dailyStats.teamToday.submittedCount}/{dailyStats.teamToday.totalStaff}
                </span>
                <span className="text-xs font-semibold text-sky-700 tabular-nums">
                  {dailyStats.teamToday.submittedRate}%
                </span>
              </div>
              <div className="mt-2 text-[12px] text-slate-500">
                {dailyStats.teamToday.missingStaff.length > 0
                  ? `Còn ${dailyStats.teamToday.missingStaff.length} nhân sự chưa nộp`
                  : 'Tất cả nhân sự đã nộp báo cáo'}
              </div>
            </>
          ) : (
            <>
              <div className="mt-2 flex items-center gap-2">
                {dailyStats?.mySubmittedToday ? (
                  <span className="inline-flex items-center gap-1.5 text-[20px] font-bold text-emerald-700">
                    <CheckCircle2 className="h-5 w-5" />
                    Đã nộp
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-[20px] font-bold text-amber-700">
                    <AlertTriangle className="h-5 w-5" />
                    Chưa nộp
                  </span>
                )}
              </div>
              <div className="mt-2 text-[12px] text-slate-500 tabular-nums">
                Tháng này đã nộp {dailyStats?.myReportsThisMonth ?? 0} báo cáo
              </div>
            </>
          )}
        </button>
      </div>

      <div className="mb-6 grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm lg:col-span-7">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="text-[16px] font-semibold text-slate-900">
                {bossUser ? 'Báo cáo hằng ngày — 7 ngày gần nhất' : 'Chuỗi báo cáo 7 ngày gần nhất'}
              </h2>
              <p className="text-xs text-slate-500">
                {bossUser
                  ? 'Số lượng nhân sự gửi báo cáo công việc theo từng ngày'
                  : `Tháng này bạn đã gửi ${dailyStats?.myReportsThisMonth ?? 0} báo cáo công việc`}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setActiveNav('daily-reports')}
              className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
            >
              Mở báo cáo ngày
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>

          {bossUser && dailyStats ? (
            <>
              <div className="grid h-32 grid-cols-7 items-end gap-2 pt-4">
                {dailyStats.teamLast7Days.map((day) => {
                  const pct =
                    day.totalStaff > 0 ? Math.round((day.count / day.totalStaff) * 100) : 0;
                  const isToday = day.date === dailyStats.todayDate;
                  const { weekday, dayMonth } = formatDayShort(day.date);
                  return (
                    <div key={day.date} className="flex h-full flex-col items-center justify-end gap-1.5">
                      <span className="text-[11px] font-semibold text-slate-700 tabular-nums">
                        {day.count}
                      </span>
                      <div className="flex h-20 w-full max-w-[38px] items-end overflow-hidden rounded-lg bg-slate-100">
                        <div
                          className={`w-full rounded-t-lg transition-all ${
                            isToday ? 'bg-indigo-600' : 'bg-indigo-400/80'
                          }`}
                          style={{ height: `${Math.max(day.count > 0 ? 12 : 4, pct)}%` }}
                        />
                      </div>
                      <div className="text-center leading-tight">
                        <div
                          className={`text-[11px] font-semibold ${
                            isToday ? 'text-indigo-700' : 'text-slate-600'
                          }`}
                        >
                          {weekday}
                        </div>
                        <div className="text-[10px] text-slate-400 tabular-nums">{dayMonth}</div>
                      </div>
                    </div>
                  );
                })}
              </div>

              {dailyStats.teamToday && dailyStats.teamToday.missingStaff.length > 0 && (
                <div className="mt-4 rounded-xl border border-amber-200/80 bg-amber-50/70 p-3">
                  <div className="mb-1.5 text-[11px] font-semibold text-amber-800">
                    Chưa nộp báo cáo hôm nay ({dailyStats.teamToday.missingStaff.length}):
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {dailyStats.teamToday.missingStaff.map((staff) => (
                      <span
                        key={staff.id}
                        className="rounded-full border border-amber-200 bg-white px-2.5 py-0.5 text-[11px] font-medium text-slate-700"
                      >
                        {staff.fullName}
                      </span>
                    ))}
                  </div>
                </div>
              )}
            </>
          ) : (
            <div className="grid grid-cols-7 gap-2">
              {(dailyStats?.myLast7Days ?? []).map((day) => {
                const isToday = day.date === dailyStats?.todayDate;
                const { weekday, dayMonth } = formatDayShort(day.date);
                return (
                  <div
                    key={day.date}
                    className={`flex flex-col items-center rounded-xl border p-2.5 text-center transition ${
                      day.submitted
                        ? 'border-emerald-200 bg-emerald-50/70'
                        : isToday
                          ? 'border-indigo-300 bg-indigo-50/60'
                          : 'border-slate-200 bg-slate-50/60'
                    }`}
                  >
                    <span
                      className={`text-[11px] font-semibold ${
                        isToday ? 'text-indigo-700' : 'text-slate-600'
                      }`}
                    >
                      {weekday}
                    </span>
                    <span className="mt-0.5 text-[10px] text-slate-400 tabular-nums">
                      {dayMonth}
                    </span>
                    <div className="mt-2">
                      {day.submitted ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-600" />
                      ) : (
                        <span
                          className={`block h-4 w-4 rounded-full border-2 ${
                            isToday ? 'border-indigo-400 bg-white' : 'border-slate-300 bg-white'
                          }`}
                        />
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex flex-col justify-between rounded-xl border border-slate-200/90 bg-white p-5 shadow-sm lg:col-span-5">
          <div>
            <div className="mb-3 flex items-center justify-between gap-2">
              <h2 className="text-[16px] font-semibold text-slate-900">
                Hiệu suất &amp; Ticket hỗ trợ
              </h2>
              <button
                type="button"
                onClick={() => setActiveNav('tickets')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
              >
                Chi tiết
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>

            <div className="flex items-center gap-4">
              <ProgressDonut
                percent={bossUser ? summary.completionRate : personalStat.completionRate}
                label="Hoàn thành"
              />
              <div className="flex-1 space-y-2 text-xs">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-emerald-500" />
                    Task đã xong
                  </span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {summary.completedTasks}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-amber-400" />
                    Task chưa xong
                  </span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {summary.incompleteTasks}
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-slate-600">
                    <span className="h-2.5 w-2.5 rounded-full bg-rose-500" />
                    Task trễ hạn
                  </span>
                  <span className="font-semibold text-rose-700 tabular-nums">
                    {summary.overdueTasks}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="mt-4 border-t border-slate-100 pt-3.5">
            <div className="mb-1.5 flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">
                Ticket hỗ trợ khách hàng ({ticketStats.total})
              </span>
              <span className="font-medium text-emerald-700 tabular-nums">
                Đã đóng {ticketCloseRate}%
              </span>
            </div>
            <div className="flex h-2 w-full overflow-hidden rounded-full bg-slate-100">
              {ticketStats.total > 0 && (
                <>
                  <div
                    className="bg-emerald-500"
                    style={{ width: `${(ticketStats.closed / ticketStats.total) * 100}%` }}
                  />
                  <div
                    className="bg-amber-400"
                    style={{ width: `${(ticketStats.inProgress / ticketStats.total) * 100}%` }}
                  />
                  <div
                    className="bg-sky-500"
                    style={{ width: `${(ticketStats.open / ticketStats.total) * 100}%` }}
                  />
                </>
              )}
            </div>
            <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500 tabular-nums">
              <span>Mới giao: {ticketStats.open}</span>
              <span>Đang xử lý: {ticketStats.inProgress}</span>
              <span>Đã đóng: {ticketStats.closed}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="mb-6 rounded-xl border border-slate-200/90 bg-white p-4 shadow-sm sm:p-5">
        <div className="mb-3 flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <h2 className="text-[16px] font-semibold text-slate-900">Phân bổ dự án theo 6 giai đoạn</h2>
          <span className="text-[13px] font-medium text-indigo-700 tabular-nums">
            Tổng {summary.totalProjects} dự án
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-6">
          {PROJECT_STAGES.map((stage) => {
            const count =
              analytics?.stageBreakdown.find((s) => s.stage === stage.key)?.count ??
              projects.filter((p) => p.currentStage === stage.key).length;
            const barPct = count > 0 ? Math.max(15, Math.round((count / maxStageCount) * 100)) : 0;
            return (
              <div
                key={stage.key}
                className={`rounded-xl border p-3 text-center transition ${
                  count > 0
                    ? 'border-indigo-200/80 bg-indigo-50/30'
                    : 'border-slate-200 bg-slate-50/70'
                }`}
              >
                <div className="text-[22px] leading-tight font-bold text-slate-900 tabular-nums">
                  {count}
                </div>
                <div className="mt-0.5 text-[12px] font-medium text-slate-600">{stage.short}</div>
                <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-slate-200/80">
                  <div
                    className="h-full rounded-full bg-indigo-600 transition-all"
                    style={{ width: `${barPct}%` }}
                  />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {bossUser && (
        <div className="mb-6 overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm">
          <div className="flex flex-col gap-3 border-b border-slate-200 px-4 py-4 sm:px-5 md:flex-row md:items-center md:justify-between">
            <div>
              <h2 className="text-[16px] font-semibold text-slate-900">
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
                  aria-label="Tìm nhân sự"
                  value={memberSearch}
                  onChange={(e) => setMemberSearch(e.target.value)}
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
      )}

      <div className="overflow-hidden rounded-xl border border-slate-200/90 bg-white shadow-sm">
        <div className="border-b border-slate-200 px-5 py-4">
          <h2 className="text-[16px] font-semibold text-slate-900">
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
            {sortProjectsByActivity(projects, conversations).map((project) => {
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
