import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { cacheInvalidatePrefix } from '../config/redis.js';
import { HttpError, type AuthUser } from '../middleware/auth.js';
import { SAFE_IMAGE_EXTENSIONS, uploadDir } from '../middleware/upload.js';
import { emitToRoom } from '../socket/emitter.js';

const VN_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface DailyReportAttachment {
  id: string;
  fileName: string;
  fileType: 'image' | 'file';
  fileSize: number;
  url: string;
}

export function getVietnamDateKey(now: Date = new Date()): string {
  return new Date(now.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
}

export function isVietnamSunday(now: Date = new Date()): boolean {
  return new Date(now.getTime() + VN_OFFSET_MS).getUTCDay() === 0;
}

function getVietnamTimeLabel(now: Date = new Date()): string {
  return new Date(now.getTime() + VN_OFFSET_MS).toISOString().slice(11, 16);
}

function formatVnDate(dateKey: string): string {
  const [y, m, d] = dateKey.split('-');
  if (!y || !m || !d) return dateKey;
  return `${d}/${m}/${y}`;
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

function normalizeAttachments(raw: unknown): DailyReportAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is DailyReportAttachment => {
      if (!item || typeof item !== 'object') return false;
      const obj = item as Record<string, unknown>;
      return (
        typeof obj.id === 'string' &&
        typeof obj.fileName === 'string' &&
        (obj.fileType === 'image' || obj.fileType === 'file') &&
        typeof obj.url === 'string'
      );
    })
    .map((item) => ({
      id: item.id,
      fileName: item.fileName,
      fileType: item.fileType,
      fileSize: typeof item.fileSize === 'number' ? item.fileSize : 0,
      url: item.url,
    }));
}

function serializeReport<T extends { attachments: unknown }>(report: T) {
  return {
    ...report,
    attachments: normalizeAttachments(report.attachments),
  };
}

export class DailyReportService {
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
          take: 45,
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

      const serializedReports = reports.map(serializeReport);
      const submittedIds = new Set(serializedReports.map((r) => r.userId));
      const missingStaff = activeStaff.filter((staff) => !submittedIds.has(staff.id));

      return {
        reportDate: targetDate,
        reports: serializedReports,
        myHistory: myHistory.map(serializeReport),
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
      reports: reports.map(serializeReport),
      myHistory: myHistory.map(serializeReport),
      stats: null,
    };
  }

  async uploadAttachment(user: AuthUser, file: Express.Multer.File): Promise<DailyReportAttachment> {
    const ext = path.extname(file.filename).toLowerCase();
    const isImage = SAFE_IMAGE_EXTENSIONS.has(ext);
    const ownerPrefix = user.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    const taggedFilename = `dr-${ownerPrefix}-${file.filename}`;
    const oldPath = path.join(uploadDir, file.filename);
    const newPath = path.join(uploadDir, taggedFilename);
    await fs.promises.rename(oldPath, newPath);

    return {
      id: crypto.randomUUID(),
      fileName: file.originalname,
      fileType: isImage ? 'image' : 'file',
      fileSize: file.size,
      url: `${env.publicBaseUrl}/api/daily-reports/attachments/${taggedFilename}`,
    };
  }

  async getAttachmentFile(user: AuthUser, filename: string) {
    if (!filename || path.basename(filename) !== filename || !filename.startsWith('dr-')) {
      throw new HttpError(400, 'Tên tệp không hợp lệ');
    }

    const ownerPrefix = user.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    const isOwnerFile = filename.startsWith(`dr-${ownerPrefix}-`);
    if (user.systemRole !== 'boss' && !isOwnerFile) {
      throw new HttpError(403, 'Bạn không có quyền xem tệp báo cáo này');
    }

    const filePath = path.join(uploadDir, filename);
    if (!fs.existsSync(filePath)) {
      throw new HttpError(410, 'Tệp đã hết hạn hoặc không còn trên máy chủ');
    }

    const ext = path.extname(filename).toLowerCase();
    return {
      filePath,
      isSafeImage: SAFE_IMAGE_EXTENSIONS.has(ext),
    };
  }

  async upsertMyReport(
    user: AuthUser,
    input: {
      reportDate?: string;
      completedWork: string;
      nextPlan?: string;
      blockers?: string;
      attachments?: DailyReportAttachment[];
    },
  ) {
    const today = getVietnamDateKey();
    const reportDate = input.reportDate || today;
    if (reportDate < today) {
      throw new HttpError(403, 'Đã qua ngày, không thể gửi hoặc chỉnh sửa báo cáo');
    }
    const existing = await prisma.dailyReport.findUnique({
      where: { userId_reportDate: { userId: user.id, reportDate } },
      select: { id: true },
    });

    const attachments = normalizeAttachments(input.attachments ?? []).slice(0, 30);
    const attachmentsJson = attachments as unknown as Prisma.InputJsonValue;

    const saved = await prisma.dailyReport.upsert({
      where: { userId_reportDate: { userId: user.id, reportDate } },
      create: {
        userId: user.id,
        reportDate,
        completedWork: input.completedWork.trim(),
        nextPlan: (input.nextPlan ?? '').trim(),
        blockers: (input.blockers ?? '').trim(),
        attachments: attachmentsJson,
      },
      update: {
        completedWork: input.completedWork.trim(),
        nextPlan: (input.nextPlan ?? '').trim(),
        blockers: (input.blockers ?? '').trim(),
        attachments: attachmentsJson,
      },
      include: reportInclude,
    });

    const serialized = serializeReport(saved);
    const bosses = await prisma.user.findMany({
      where: { systemRole: 'boss', isActive: true, id: { not: user.id } },
      select: { id: true },
    });

    await Promise.all(
      bosses.map(async (boss) => {
        emitToRoom(`user:${boss.id}`, 'daily_report_submitted', { report: serialized });
      }),
    );

    if (!existing) {
      const timeLabel = getVietnamTimeLabel(saved.updatedAt);
      const dateLabel = formatVnDate(reportDate);
      const firstLine = serialized.completedWork.split('\n')[0]?.slice(0, 110) ?? '';
      const attachSuffix =
        attachments.length > 0 ? ` · ${attachments.length} tệp đính kèm` : '';
      const body = `${firstLine || 'Xem chi tiết báo cáo công việc'}${attachSuffix}`;

      await Promise.all(
        bosses.map(async (boss) => {
          const notification = await prisma.notification.create({
            data: {
              userId: boss.id,
              type: 'daily_digest',
              title: `${serialized.user.fullName} đã gửi báo cáo ngày ${dateLabel} (${timeLabel})`,
              body,
              referenceType: 'task',
              referenceId: 'daily-reports',
            },
          });
          emitToRoom(`user:${boss.id}`, 'progress_reminder', notification);
        }),
      );
    }

    emitToRoom(`user:${user.id}`, 'daily_report_submitted', { report: serialized });
    void cacheInvalidatePrefix('analytics:overview:');

    return serialized;
  }
}
