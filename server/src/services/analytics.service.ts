import type { ProjectStage, SystemRole, TaskStatus, TicketStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { cacheGet, cacheSet } from '../config/redis.js';
import type { AuthUser } from '../middleware/auth.js';
import { getVietnamDateKey } from './daily-report.service.js';

const ALL_STAGES: ProjectStage[] = [
  'survey',
  'quotation',
  'implementation',
  'testing',
  'review',
  'completed',
];

const DAY_MS = 24 * 60 * 60 * 1000;

export interface AnalyticsUserInput {
  id: string;
  fullName: string;
  email: string;
  systemRole: SystemRole;
}

export interface AnalyticsProjectInput {
  id: string;
  currentStage: ProjectStage;
  deadline: Date | null;
}

export interface AnalyticsTaskInput {
  id: string;
  status: TaskStatus;
  deadline: Date | null;
  assignees: { userId: string }[];
}

export interface AnalyticsDailyReportInput {
  userId: string;
  reportDate: string;
}

export interface AnalyticsTicketInput {
  status: TicketStatus;
  deadline: Date | null;
}

export interface MemberTaskStat {
  userId: string;
  fullName: string;
  email: string;
  systemRole: SystemRole;
  totalTasks: number;
  completedTasks: number;
  incompleteTasks: number;
  overdueTasks: number;
  completionRate: number;
}

export interface DailyReportAnalytics {
  todayDate: string;
  mySubmittedToday: boolean;
  myReportsThisMonth: number;
  myLast7Days: { date: string; submitted: boolean }[];
  myReportDates: string[];
  memberReportDates: { userId: string; fullName: string; dates: string[] }[];
  teamToday: {
    totalStaff: number;
    submittedCount: number;
    submittedRate: number;
    missingStaff: { id: string; fullName: string }[];
  } | null;
  teamLast7Days: { date: string; count: number; totalStaff: number }[];
}

export interface TicketAnalytics {
  total: number;
  open: number;
  inProgress: number;
  closed: number;
  overdue: number;
}

export interface AnalyticsOverview {
  summary: {
    totalProjects: number;
    overdueProjects: number;
    dueSoonProjects: number;
    completedProjects: number;
    totalTasks: number;
    completedTasks: number;
    incompleteTasks: number;
    overdueTasks: number;
    completionRate: number;
  };
  stageBreakdown: { stage: ProjectStage; count: number }[];
  memberStats: MemberTaskStat[];
  dailyReports: DailyReportAnalytics;
  tickets: TicketAnalytics;
}

function getLast7VietnamDateKeys(now: Date): string[] {
  const keys: string[] = [];
  for (let i = 6; i >= 0; i -= 1) {
    keys.push(getVietnamDateKey(new Date(now.getTime() - i * DAY_MS)));
  }
  return keys;
}

export function buildAnalyticsOverview(
  users: AnalyticsUserInput[],
  projects: AnalyticsProjectInput[],
  tasks: AnalyticsTaskInput[],
  now: Date = new Date(),
  extra?: {
    currentUserId?: string;
    isBoss?: boolean;
    dailyReports?: AnalyticsDailyReportInput[];
    tickets?: AnalyticsTicketInput[];
  },
): AnalyticsOverview {
  const nowMs = now.getTime();
  const soonMs = nowMs + DAY_MS;

  let overdueProjects = 0;
  let dueSoonProjects = 0;
  let completedProjects = 0;
  const stageCounts = new Map<ProjectStage, number>(ALL_STAGES.map((s) => [s, 0]));

  for (const project of projects) {
    stageCounts.set(project.currentStage, (stageCounts.get(project.currentStage) ?? 0) + 1);
    if (project.currentStage === 'completed') {
      completedProjects += 1;
      continue;
    }
    if (project.deadline) {
      const dl = project.deadline.getTime();
      if (dl < nowMs) overdueProjects += 1;
      else if (dl <= soonMs) dueSoonProjects += 1;
    }
  }

  let completedTasks = 0;
  let incompleteTasks = 0;
  let overdueTasks = 0;

  const memberBuckets = new Map<
    string,
    { completed: number; incomplete: number; overdue: number; seenTaskIds: Set<string> }
  >();
  for (const user of users) {
    memberBuckets.set(user.id, {
      completed: 0,
      incomplete: 0,
      overdue: 0,
      seenTaskIds: new Set<string>(),
    });
  }

  for (const task of tasks) {
    const isDone = task.status === 'done';
    const isOverdue = !isDone && task.deadline !== null && task.deadline.getTime() < nowMs;

    if (isDone) {
      completedTasks += 1;
    } else {
      incompleteTasks += 1;
      if (isOverdue) overdueTasks += 1;
    }

    for (const assignee of task.assignees) {
      const bucket = memberBuckets.get(assignee.userId);
      if (!bucket || bucket.seenTaskIds.has(task.id)) continue;
      bucket.seenTaskIds.add(task.id);
      if (isDone) {
        bucket.completed += 1;
      } else {
        bucket.incomplete += 1;
        if (isOverdue) bucket.overdue += 1;
      }
    }
  }

  const totalTasks = tasks.length;
  const completionRate = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const memberStats: MemberTaskStat[] = users
    .map((user) => {
      const bucket = memberBuckets.get(user.id)!;
      const total = bucket.completed + bucket.incomplete;
      return {
        userId: user.id,
        fullName: user.fullName,
        email: user.email,
        systemRole: user.systemRole,
        totalTasks: total,
        completedTasks: bucket.completed,
        incompleteTasks: bucket.incomplete,
        overdueTasks: bucket.overdue,
        completionRate: total > 0 ? Math.round((bucket.completed / total) * 100) : 0,
      };
    })
    .sort((a, b) => {
      if (b.overdueTasks !== a.overdueTasks) return b.overdueTasks - a.overdueTasks;
      if (b.incompleteTasks !== a.incompleteTasks) return b.incompleteTasks - a.incompleteTasks;
      if (b.totalTasks !== a.totalTasks) return b.totalTasks - a.totalTasks;
      return a.fullName.localeCompare(b.fullName, 'vi');
    });

  const last7Keys = getLast7VietnamDateKeys(now);
  const todayDate = last7Keys[last7Keys.length - 1];
  const monthPrefix = todayDate.slice(0, 7);
  const currentUserId = extra?.currentUserId ?? users[0]?.id ?? '';
  const isBoss = extra?.isBoss ?? false;
  const reportRows = extra?.dailyReports ?? [];

  const myReportDates = new Set<string>();
  let myReportsThisMonth = 0;
  for (const row of reportRows) {
    if (row.userId !== currentUserId) continue;
    myReportDates.add(row.reportDate);
    if (row.reportDate.startsWith(monthPrefix)) {
      myReportsThisMonth += 1;
    }
  }

  const staffUsers = users.filter((u) => u.systemRole === 'staff');
  const staffIdSet = new Set(staffUsers.map((u) => u.id));
  const reportsByDate = new Map<string, Set<string>>();
  const datesByUser = new Map<string, Set<string>>();
  for (const key of last7Keys) {
    reportsByDate.set(key, new Set<string>());
  }
  for (const row of reportRows) {
    let userSet = datesByUser.get(row.userId);
    if (!userSet) {
      userSet = new Set<string>();
      datesByUser.set(row.userId, userSet);
    }
    userSet.add(row.reportDate);

    if (!staffIdSet.has(row.userId)) continue;
    const bucket = reportsByDate.get(row.reportDate);
    if (bucket) bucket.add(row.userId);
  }

  const todayStaffSubmitted = reportsByDate.get(todayDate) ?? new Set<string>();
  const missingStaff = staffUsers
    .filter((u) => !todayStaffSubmitted.has(u.id))
    .map((u) => ({ id: u.id, fullName: u.fullName }));

  const memberReportDates = isBoss
    ? users
        .slice()
        .sort((a, b) => a.fullName.localeCompare(b.fullName, 'vi'))
        .map((u) => ({
          userId: u.id,
          fullName: u.fullName,
          dates: Array.from(datesByUser.get(u.id) ?? []).sort(),
        }))
    : [];

  const dailyReports: DailyReportAnalytics = {
    todayDate,
    mySubmittedToday: myReportDates.has(todayDate),
    myReportsThisMonth,
    myLast7Days: last7Keys.map((date) => ({
      date,
      submitted: myReportDates.has(date),
    })),
    myReportDates: Array.from(myReportDates).sort(),
    memberReportDates,
    teamToday: isBoss
      ? {
          totalStaff: staffUsers.length,
          submittedCount: staffUsers.length - missingStaff.length,
          submittedRate:
            staffUsers.length > 0
              ? Math.round(((staffUsers.length - missingStaff.length) / staffUsers.length) * 100)
              : 0,
          missingStaff,
        }
      : null,
    teamLast7Days: isBoss
      ? last7Keys.map((date) => ({
          date,
          count: reportsByDate.get(date)?.size ?? 0,
          totalStaff: staffUsers.length,
        }))
      : [],
  };

  const ticketRows = extra?.tickets ?? [];
  let openTickets = 0;
  let inProgressTickets = 0;
  let closedTickets = 0;
  let overdueTickets = 0;
  for (const t of ticketRows) {
    if (t.status === 'open') openTickets += 1;
    else if (t.status === 'in_progress') inProgressTickets += 1;
    else if (t.status === 'closed') closedTickets += 1;

    if (t.status !== 'closed' && t.deadline !== null && t.deadline.getTime() < nowMs) {
      overdueTickets += 1;
    }
  }

  return {
    summary: {
      totalProjects: projects.length,
      overdueProjects,
      dueSoonProjects,
      completedProjects,
      totalTasks,
      completedTasks,
      incompleteTasks,
      overdueTasks,
      completionRate,
    },
    stageBreakdown: ALL_STAGES.map((stage) => ({
      stage,
      count: stageCounts.get(stage) ?? 0,
    })),
    memberStats,
    dailyReports,
    tickets: {
      total: ticketRows.length,
      open: openTickets,
      inProgress: inProgressTickets,
      closed: closedTickets,
      overdue: overdueTickets,
    },
  };
}

export class AnalyticsService {
  async getOverview(user: AuthUser): Promise<AnalyticsOverview> {
    const isBossUser = user.systemRole === 'boss';
    const cacheKey = `analytics:overview:${isBossUser ? 'boss' : user.id}`;
    const cached = await cacheGet<AnalyticsOverview>(cacheKey);
    if (cached) return cached;

    const now = new Date();
    const minReportDate = getVietnamDateKey(new Date(now.getTime() - 371 * DAY_MS));

    const [users, projects, tasks, dailyReports, tickets] = await Promise.all([
      prisma.user.findMany({
        where: isBossUser ? { isActive: true } : { id: user.id },
        select: { id: true, fullName: true, email: true, systemRole: true },
        take: 500,
      }),
      prisma.project.findMany({
        where: isBossUser ? undefined : { members: { some: { userId: user.id } } },
        select: { id: true, currentStage: true, deadline: true },
        take: 500,
      }),
      prisma.task.findMany({
        where: isBossUser
          ? undefined
          : {
              assignees: { some: { userId: user.id } },
              project: { members: { some: { userId: user.id } } },
            },
        select: {
          id: true,
          status: true,
          deadline: true,
          assignees: isBossUser
            ? { select: { userId: true } }
            : { where: { userId: user.id }, select: { userId: true } },
        },
        take: 2000,
      }),
      prisma.dailyReport.findMany({
        where: isBossUser
          ? { reportDate: { gte: minReportDate } }
          : { userId: user.id, reportDate: { gte: minReportDate } },
        select: { userId: true, reportDate: true },
        take: 15000,
      }),
      prisma.supportTicket.findMany({
        where: isBossUser ? undefined : { assigneeId: user.id },
        select: { status: true, deadline: true },
        take: 1000,
      }),
    ]);

    const overview = buildAnalyticsOverview(users, projects, tasks, now, {
      currentUserId: user.id,
      isBoss: isBossUser,
      dailyReports,
      tickets,
    });
    void cacheSet(cacheKey, overview, 30);
    return overview;
  }
}
