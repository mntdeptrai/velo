import { prisma } from '../config/prisma.js';
import type { AuthUser } from '../middleware/auth.js';
import { emitToRoom } from '../socket/emitter.js';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export function getVietnamDateKey(now: Date = new Date()): string {
  return new Date(now.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

function getVietnamDayBounds(dateKey: string): { start: Date; end: Date } {
  const start = new Date(`${dateKey}T00:00:00.000+07:00`);
  const end = new Date(`${dateKey}T23:59:59.999+07:00`);
  return { start, end };
}

const reportInclude = {
  user: {
    select: {
      id: true,
      fullName: true,
      email: true,
      avatarUrl: true,
      systemRole: true,
    },
  },
} as const;

export class DailyReportService {
  async getAutoDraft(user: AuthUser, dateKey?: string) {
    const targetDate = dateKey || getVietnamDateKey();
    const { start, end } = getVietnamDayBounds(targetDate);

    const [tasks, existingReport] = await Promise.all([
      prisma.task.findMany({
        where: {
          assignees: { some: { userId: user.id } },
          ...(user.systemRole !== 'boss'
            ? { project: { members: { some: { userId: user.id } } } }
            : {}),
        },
        include: {
          project: { select: { id: true, code: true, name: true } },
        },
        orderBy: [{ updatedAt: 'desc' }],
        take: 100,
      }),
      prisma.dailyReport.findUnique({
        where: { userId_reportDate: { userId: user.id, reportDate: targetDate } },
        include: reportInclude,
      }),
    ]);

    const updatedToday = tasks.filter(
      (t) => t.updatedAt >= start && t.updatedAt <= end,
    );
    const doneOrUpdatedToday = updatedToday.filter(
      (t) => t.status === 'done' || t.status === 'review' || t.progressPercent > 0,
    );
    const inProgressTasks = tasks.filter(
      (t) => t.status === 'in_progress' || t.status === 'review',
    );
    const upcomingTasks = tasks.filter(
      (t) => t.status === 'todo' || t.status === 'in_progress',
    );

    const completedLines: string[] = [];
    const seenCompleted = new Set<string>();
    for (const t of [...doneOrUpdatedToday, ...inProgressTasks]) {
      if (seenCompleted.has(t.id)) continue;
      seenCompleted.add(t.id);
      const statusLabel =
        t.status === 'done'
          ? 'Hoàn thành 100%'
          : t.status === 'review'
            ? `Chờ review (${t.progressPercent}%)`
            : `Đang làm (${t.progressPercent}%)`;
      completedLines.push(`- [${t.project.code}] ${t.title} — ${statusLabel}`);
      if (completedLines.length >= 12) break;
    }

    const nextLines: string[] = [];
    for (const t of upcomingTasks) {
      if (t.status === 'done') continue;
      nextLines.push(`- [${t.project.code}] ${t.title} (${t.progressPercent}%)`);
      if (nextLines.length >= 8) break;
    }

    return {
      reportDate: targetDate,
      existingReport,
      suggestedCompletedWork: completedLines.join('\n'),
      suggestedNextPlan: nextLines.join('\n'),
      summary: {
        updatedTodayCount: updatedToday.length,
        doneTodayCount: updatedToday.filter((t) => t.status === 'done').length,
        openCount: tasks.filter((t) => t.status !== 'done').length,
      },
    };
  }

  async listReports(user: AuthUser, filters: { date?: string; userId?: string }) {
    const targetDate = filters.date || getVietnamDateKey();

    if (user.systemRole === 'boss') {
      const [reports, myHistory, activeStaff] = await Promise.all([
        prisma.dailyReport.findMany({
          where: {
            reportDate: targetDate,
            ...(filters.userId ? { userId: filters.userId } : {}),
          },
          include: reportInclude,
          orderBy: [{ updatedAt: 'desc' }],
        }),
        prisma.dailyReport.findMany({
          where: { userId: user.id },
          include: reportInclude,
          orderBy: [{ reportDate: 'desc' }],
          take: 30,
        }),
        prisma.user.findMany({
          where: { isActive: true, systemRole: 'staff' },
          select: {
            id: true,
            fullName: true,
            email: true,
            avatarUrl: true,
            systemRole: true,
          },
          orderBy: [{ fullName: 'asc' }],
        }),
      ]);

      const submittedIds = new Set(reports.map((r) => r.userId));
      const missingStaff = activeStaff.filter((staff) => !submittedIds.has(staff.id));

      return {
        reportDate: targetDate,
        reports,
        myHistory,
        stats: {
          totalStaff: activeStaff.length,
          submittedStaffCount: activeStaff.length - missingStaff.length,
          missingStaff,
        },
      };
    }

    const [reports, myHistory] = await Promise.all([
      prisma.dailyReport.findMany({
        where: { userId: user.id, reportDate: targetDate },
        include: reportInclude,
      }),
      prisma.dailyReport.findMany({
        where: { userId: user.id },
        include: reportInclude,
        orderBy: [{ reportDate: 'desc' }],
        take: 45,
      }),
    ]);

    return {
      reportDate: targetDate,
      reports,
      myHistory,
      stats: null,
    };
  }

  async upsertMyReport(
    user: AuthUser,
    input: {
      reportDate?: string;
      completedWork: string;
      nextPlan?: string;
      blockers?: string;
    },
  ) {
    const reportDate = input.reportDate || getVietnamDateKey();
    const existing = await prisma.dailyReport.findUnique({
      where: { userId_reportDate: { userId: user.id, reportDate } },
      select: { id: true },
    });

    const saved = await prisma.dailyReport.upsert({
      where: { userId_reportDate: { userId: user.id, reportDate } },
      create: {
        userId: user.id,
        reportDate,
        completedWork: input.completedWork.trim(),
        nextPlan: (input.nextPlan ?? '').trim(),
        blockers: (input.blockers ?? '').trim(),
      },
      update: {
        completedWork: input.completedWork.trim(),
        nextPlan: (input.nextPlan ?? '').trim(),
        blockers: (input.blockers ?? '').trim(),
      },
      include: reportInclude,
    });

    if (user.systemRole !== 'boss') {
      const bosses = await prisma.user.findMany({
        where: { systemRole: 'boss', isActive: true },
        select: { id: true },
      });

      await Promise.all(
        bosses.map(async (boss) => {
          emitToRoom(`user:${boss.id}`, 'daily_report_submitted', { report: saved });
          if (!existing) {
            const firstLine = saved.completedWork.split('\n')[0]?.slice(0, 120) ?? '';
            const notification = await prisma.notification.create({
              data: {
                userId: boss.id,
                type: 'daily_digest',
                title: `${saved.user.fullName} đã nộp báo cáo ngày ${reportDate}`,
                body: firstLine || 'Bấm để xem chi tiết báo cáo công việc.',
                referenceType: 'task',
                referenceId: 'daily-reports',
              },
            });
            emitToRoom(`user:${boss.id}`, 'progress_reminder', notification);
          }
        }),
      );
    }

    return saved;
  }
}
