import fs from 'node:fs/promises';
import path from 'node:path';
import cron from 'node-cron';
import { Prisma, type NotificationReferenceType, type NotificationType } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { uploadDir } from '../middleware/upload.js';
import { emitToRoom } from '../socket/emitter.js';
import { getVietnamDateKey, isVietnamSunday } from '../services/daily-report.service.js';

export type ReminderWindow = 'overdue' | '2h' | '24h' | null;

export const STALE_PROJECT_DAYS = 7;

export function isProjectStale(
  lastActivityAt: Date,
  now: Date,
  staleDays: number = STALE_PROJECT_DAYS,
): boolean {
  return now.getTime() - lastActivityAt.getTime() >= staleDays * 24 * 60 * 60 * 1000;
}

export function classifyDeadlineWindow(deadline: Date, now: Date): ReminderWindow {
  const diffHours = (deadline.getTime() - now.getTime()) / (60 * 60 * 1000);
  if (diffHours < 0) return 'overdue';
  if (diffHours <= 2) return '2h';
  if (diffHours <= 24) return '24h';
  return null;
}

async function dispatchDeduplicatedNotification(input: {
  userId: string;
  type: NotificationType;
  title: string;
  body: string;
  referenceType: NotificationReferenceType;
  referenceId: string;
  dedupKey: string;
}) {
  try {
    const notification = await prisma.notification.create({ data: input });
    emitToRoom(`user:${input.userId}`, 'progress_reminder', notification);
  } catch (err) {
    if (err instanceof Prisma.PrismaClientKnownRequestError && err.code === 'P2002') {
      return;
    }
    console.error('Failed to dispatch notification:', err);
  }
}

async function getOpenTaskCountsByStaff(): Promise<Map<string, number>> {
  const assignments = await prisma.taskAssignee.findMany({
    where: {
      task: { status: { not: 'done' } },
      user: { isActive: true, systemRole: 'staff' },
    },
    select: { userId: true, taskId: true },
    distinct: ['userId', 'taskId'],
  });
  const counts = new Map<string, number>();
  for (const row of assignments) {
    counts.set(row.userId, (counts.get(row.userId) ?? 0) + 1);
  }
  return counts;
}

export async function runDeadlineScan(now: Date = new Date()): Promise<void> {
  const dayKey = now.toISOString().slice(0, 10);
  const bosses = await prisma.user.findMany({
    where: { systemRole: 'boss', isActive: true },
    select: { id: true },
  });

  const tasks = await prisma.task.findMany({
    where: {
      status: { not: 'done' },
      deadline: { not: null, lte: new Date(now.getTime() + 24 * 60 * 60 * 1000) },
    },
    include: {
      project: { select: { code: true, name: true } },
      assignees: { where: { user: { isActive: true } }, select: { userId: true } },
    },
    take: 500,
  });

  for (const task of tasks) {
    if (!task.deadline) continue;
    const window = classifyDeadlineWindow(task.deadline, now);
    if (!window) continue;

    const isOverdue = window === 'overdue';
    const type: NotificationType = isOverdue ? 'overdue' : 'deadline_soon';
    const title = isOverdue
      ? `Task quá hạn: ${task.title}`
      : `Task sắp đến hạn (${window}): ${task.title}`;
    const body = `Dự án ${task.project.code} — ${task.project.name}`;

    const recipients = new Set(task.assignees.map((a) => a.userId));

    for (const userId of recipients) {
      const dedupKey = isOverdue
        ? `task:${task.id}:overdue:${dayKey}:${userId}`
        : `task:${task.id}:${window}:${userId}`;
      await dispatchDeduplicatedNotification({
        userId,
        type,
        title,
        body,
        referenceType: 'task',
        referenceId: task.id,
        dedupKey,
      });
    }
  }

  const projects = await prisma.project.findMany({
    where: {
      currentStage: { not: 'completed' },
      deadline: { not: null, lte: new Date(now.getTime() + 24 * 60 * 60 * 1000) },
    },
    include: {
      members: {
        where: { user: { isActive: true } },
        select: { userId: true },
      },
    },
    take: 200,
  });

  for (const project of projects) {
    if (!project.deadline) continue;
    const window = classifyDeadlineWindow(project.deadline, now);
    if (!window) continue;

    const isOverdue = window === 'overdue';
    const type: NotificationType = isOverdue ? 'overdue' : 'deadline_soon';
    const title = isOverdue
      ? `Dự án quá hạn: ${project.code} — ${project.name}`
      : `Dự án sắp hạn (${window}): ${project.code} — ${project.name}`;
    const body = `Tiến độ hiện tại: ${project.progressPercent}%`;

    const recipients = new Set<string>([
      ...bosses.map((b) => b.id),
      ...project.members.map((m) => m.userId),
    ]);

    for (const userId of recipients) {
      const dedupKey = isOverdue
        ? `project:${project.id}:overdue:${dayKey}:${userId}`
        : `project:${project.id}:${window}:${userId}`;
      await dispatchDeduplicatedNotification({
        userId,
        type,
        title,
        body,
        referenceType: 'project',
        referenceId: project.id,
        dedupKey,
      });
    }
  }

  await runStaleProjectScan(now);
}

export async function runStaleProjectScan(now: Date = new Date()): Promise<void> {
  const dayKey = now.toISOString().slice(0, 10);
  const staleCutoff = new Date(now.getTime() - STALE_PROJECT_DAYS * 24 * 60 * 60 * 1000);

  const [bosses, staleProjects] = await Promise.all([
    prisma.user.findMany({
      where: { systemRole: 'boss', isActive: true },
      select: { id: true },
    }),
    prisma.project.findMany({
      where: {
        currentStage: { not: 'completed' },
        updatedAt: { lte: staleCutoff },
        tasks: { none: { updatedAt: { gt: staleCutoff } } },
        stageLogs: { none: { createdAt: { gt: staleCutoff } } },
        OR: [
          { conversation: { is: null } },
          { conversation: { is: { lastMessageAt: null } } },
          { conversation: { is: { lastMessageAt: { lte: staleCutoff } } } },
        ],
      },
      include: {
        members: {
          where: { user: { isActive: true } },
          select: { userId: true },
        },
      },
      take: 200,
    }),
  ]);

  for (const project of staleProjects) {
    const recipients = new Set<string>([
      ...bosses.map((b) => b.id),
      ...project.members.map((m) => m.userId),
    ]);

    for (const userId of recipients) {
      await dispatchDeduplicatedNotification({
        userId,
        type: 'daily_digest',
        title: `Dự án quá 7 ngày chưa cập nhật: ${project.code} — ${project.name}`,
        body: `Tiến độ hiện tại: ${project.progressPercent}%. Vui lòng kiểm tra và cập nhật tiến độ.`,
        referenceType: 'project',
        referenceId: project.id,
        dedupKey: `project:${project.id}:stale7d:${dayKey}:${userId}`,
      });
    }
  }
}

export async function runMorningDigest(now: Date = new Date()): Promise<void> {
  if (isVietnamSunday(now)) return;
  const dayKey = now.toISOString().slice(0, 10);
  const [users, activeProjectsCount, openTaskCounts] = await Promise.all([
    prisma.user.findMany({
      where: { isActive: true },
      select: { id: true, systemRole: true },
    }),
    prisma.project.count({
      where: { currentStage: { not: 'completed' } },
    }),
    getOpenTaskCountsByStaff(),
  ]);

  for (const u of users) {
    if (u.systemRole === 'boss') {
      if (activeProjectsCount === 0) continue;
      await dispatchDeduplicatedNotification({
        userId: u.id,
        type: 'daily_digest',
        title: 'Báo cáo tiến độ đầu ngày (08:30)',
        body: `Hiện có ${activeProjectsCount} dự án chưa hoàn thành cần theo dõi.`,
        referenceType: 'project',
        referenceId: 'dashboard',
        dedupKey: `digest:morning:${dayKey}:${u.id}`,
      });
    } else {
      const openTasks = openTaskCounts.get(u.id) ?? 0;
      if (openTasks === 0) continue;
      await dispatchDeduplicatedNotification({
        userId: u.id,
        type: 'daily_digest',
        title: 'Nhắc việc đầu ngày (08:30)',
        body: `Bạn còn ${openTasks} task chưa hoàn thành.`,
        referenceType: 'task',
        referenceId: 'my-tasks',
        dedupKey: `digest:morning:${dayKey}:${u.id}`,
      });
    }
  }
}

export async function runEveningCheckin(now: Date = new Date()): Promise<void> {
  if (isVietnamSunday(now)) return;
  const dayKey = getVietnamDateKey(now);
  const [openTaskCounts, activeStaff, submittedToday] = await Promise.all([
    getOpenTaskCountsByStaff(),
    prisma.user.findMany({
      where: { isActive: true, systemRole: 'staff' },
      select: { id: true },
    }),
    prisma.dailyReport.findMany({
      where: { reportDate: dayKey },
      select: { userId: true },
    }),
  ]);

  const submittedIds = new Set(submittedToday.map((r) => r.userId));

  for (const staff of activeStaff) {
    if (submittedIds.has(staff.id)) continue;
    const openTasks = openTaskCounts.get(staff.id) ?? 0;
    const body =
      openTasks > 0
        ? `Bạn còn ${openTasks} task đang mở. Hãy nộp báo cáo công việc cuối ngày trước khi nghỉ.`
        : 'Đừng quên nộp báo cáo công việc hôm nay trước khi kết thúc ngày làm việc.';
    await dispatchDeduplicatedNotification({
      userId: staff.id,
      type: 'daily_digest',
      title: 'Nhắc nộp báo cáo cuối ngày (17:00)',
      body,
      referenceType: 'task',
      referenceId: 'daily-reports',
      dedupKey: `digest:evening:${dayKey}:${staff.id}`,
    });
  }
}

export async function cleanupExpiredAttachments(
  dir: string = uploadDir,
  ttlDays: number = env.attachmentTtlDays,
  now: Date = new Date(),
): Promise<number> {
  const cutoffMs = now.getTime() - ttlDays * 24 * 60 * 60 * 1000;
  let removed = 0;
  let entries: string[] = [];
  try {
    entries = await fs.readdir(dir);
  } catch {
    return 0;
  }

  for (const name of entries) {
    const filePath = path.join(dir, name);
    try {
      const stat = await fs.stat(filePath);
      if (stat.isFile() && stat.mtimeMs < cutoffMs) {
        await fs.unlink(filePath);
        removed += 1;
      }
    } catch {
    }
  }
  return removed;
}

export function startReminderJobs(): void {
  cron.schedule('*/15 * * * *', () => {
    void runDeadlineScan();
  });
  cron.schedule(
    '30 8 * * 1-6',
    () => {
      void runMorningDigest();
    },
    { timezone: 'Asia/Ho_Chi_Minh' },
  );
  cron.schedule(
    '0 17 * * 1-6',
    () => {
      void runEveningCheckin();
    },
    { timezone: 'Asia/Ho_Chi_Minh' },
  );
  cron.schedule('0 3 * * *', () => {
    void cleanupExpiredAttachments();
  });
}
