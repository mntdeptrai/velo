import type { ProjectStage, SystemRole, TaskStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { cacheGet, cacheSet } from '../config/redis.js';
import type { AuthUser } from '../middleware/auth.js';

const ALL_STAGES: ProjectStage[] = [
  'survey',
  'quotation',
  'implementation',
  'testing',
  'review',
  'completed',
];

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
}

export function buildAnalyticsOverview(
  users: AnalyticsUserInput[],
  projects: AnalyticsProjectInput[],
  tasks: AnalyticsTaskInput[],
  now: Date = new Date(),
): AnalyticsOverview {
  const nowMs = now.getTime();
  const soonMs = nowMs + 24 * 60 * 60 * 1000;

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
  };
}

export class AnalyticsService {
  async getOverview(user: AuthUser): Promise<AnalyticsOverview> {
    const isBossUser = user.systemRole === 'boss';
    const cacheKey = `analytics:overview:${isBossUser ? 'boss' : user.id}`;
    const cached = await cacheGet<AnalyticsOverview>(cacheKey);
    if (cached) return cached;

    const [users, projects, tasks] = await Promise.all([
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
    ]);

    const overview = buildAnalyticsOverview(users, projects, tasks);
    void cacheSet(cacheKey, overview, 30);
    return overview;
  }
}
