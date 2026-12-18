import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type { Prisma, TaskPriority, TicketStatus } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import { cacheInvalidatePrefix } from '../config/redis.js';
import { HttpError, type AuthUser } from '../middleware/auth.js';
import { SAFE_IMAGE_EXTENSIONS, uploadDir } from '../middleware/upload.js';
import { emitToRoom } from '../socket/emitter.js';

export interface TicketAttachment {
  id: string;
  fileName: string;
  fileType: 'image' | 'file';
  fileSize: number;
  url: string;
}

const ticketUserSelect = {
  id: true,
  fullName: true,
  email: true,
  avatarUrl: true,
  systemRole: true,
} as const;

const ticketInclude = {
  creator: { select: ticketUserSelect },
  assignee: { select: ticketUserSelect },
  closedBy: { select: ticketUserSelect },
} as const;

function normalizeAttachments(raw: unknown): TicketAttachment[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .filter((item): item is TicketAttachment => {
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

function serializeTicket<T extends { resolutionAttachments: unknown }>(ticket: T) {
  return {
    ...ticket,
    resolutionAttachments: normalizeAttachments(ticket.resolutionAttachments),
  };
}

export function formatTicketCode(seq: number): string {
  return `TK-${String(Math.max(1, seq)).padStart(3, '0')}`;
}

export class TicketService {
  async listTickets(
    user: AuthUser,
    filters: { status?: TicketStatus; assigneeId?: string },
  ) {
    const isBoss = user.systemRole === 'boss';
    const rows = await prisma.supportTicket.findMany({
      where: {
        ...(isBoss ? {} : { assigneeId: user.id }),
        ...(filters.status ? { status: filters.status } : {}),
        ...(isBoss && filters.assigneeId ? { assigneeId: filters.assigneeId } : {}),
      },
      include: ticketInclude,
      orderBy: [{ status: 'asc' }, { createdAt: 'desc' }],
      take: 300,
    });
    return rows.map(serializeTicket);
  }

  private async generateNextCode(): Promise<string> {
    const latest = await prisma.supportTicket.findMany({
      select: { code: true },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });
    let maxSeq = 0;
    for (const row of latest) {
      const m = /^TK-(\d+)$/i.exec(row.code.trim());
      if (m) {
        const n = Number(m[1]);
        if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
      }
    }
    return formatTicketCode(maxSeq + 1);
  }

  async createTicket(
    user: AuthUser,
    input: {
      customerName: string;
      customerContact?: string;
      title: string;
      description?: string;
      priority: TaskPriority;
      deadline?: string | null;
      assigneeId: string;
    },
  ) {
    const assignee = await prisma.user.findFirst({
      where: { id: input.assigneeId, isActive: true },
      select: { id: true, fullName: true },
    });
    if (!assignee) {
      throw new HttpError(400, 'Nhân sự được chỉ định không tồn tại hoặc đã bị vô hiệu hóa');
    }

    const code = await this.generateNextCode();
    const created = await prisma.supportTicket.create({
      data: {
        code,
        customerName: input.customerName.trim(),
        customerContact: (input.customerContact ?? '').trim(),
        title: input.title.trim(),
        description: (input.description ?? '').trim(),
        priority: input.priority,
        status: 'open',
        deadline: input.deadline ? new Date(input.deadline) : null,
        createdBy: user.id,
        assigneeId: assignee.id,
      },
      include: ticketInclude,
    });

    const serialized = serializeTicket(created);

    if (assignee.id !== user.id) {
      const notification = await prisma.notification.create({
        data: {
          userId: assignee.id,
          type: 'task_assigned',
          title: `Ticket hỗ trợ mới ${serialized.code} — ${serialized.customerName}`,
          body: serialized.title,
          referenceType: 'task',
          referenceId: 'tickets',
        },
      });
      emitToRoom(`user:${assignee.id}`, 'progress_reminder', notification);
    }

    emitToRoom(`user:${assignee.id}`, 'ticket_updated', { ticketId: serialized.id });
    emitToRoom(`user:${user.id}`, 'ticket_updated', { ticketId: serialized.id });
    void cacheInvalidatePrefix('analytics:overview:');

    return serialized;
  }

  async updateStatus(user: AuthUser, ticketId: string, status: 'open' | 'in_progress') {
    const existing = await prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: { id: true, assigneeId: true, createdBy: true, status: true },
    });
    if (!existing) throw new HttpError(404, 'Không tìm thấy ticket');

    if (user.systemRole !== 'boss' && existing.assigneeId !== user.id) {
      throw new HttpError(403, 'Bạn không có quyền cập nhật ticket này');
    }
    if (existing.status === 'closed' && user.systemRole !== 'boss') {
      throw new HttpError(400, 'Ticket đã đóng, chỉ Boss mới có thể mở lại');
    }

    const updated = await prisma.supportTicket.update({
      where: { id: ticketId },
      data: {
        status,
        ...(existing.status === 'closed' ? { closedAt: null, closedById: null } : {}),
      },
      include: ticketInclude,
    });

    const serialized = serializeTicket(updated);
    emitToRoom(`user:${existing.assigneeId}`, 'ticket_updated', { ticketId: serialized.id });
    emitToRoom(`user:${existing.createdBy}`, 'ticket_updated', { ticketId: serialized.id });
    void cacheInvalidatePrefix('analytics:overview:');
    return serialized;
  }

  async closeTicket(
    user: AuthUser,
    ticketId: string,
    input: {
      resolutionReport: string;
      attachments?: TicketAttachment[];
    },
  ) {
    const existing = await prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: { id: true, code: true, customerName: true, assigneeId: true, createdBy: true },
    });
    if (!existing) throw new HttpError(404, 'Không tìm thấy ticket');

    if (user.systemRole !== 'boss' && existing.assigneeId !== user.id) {
      throw new HttpError(403, 'Chỉ người được giao ticket hoặc Boss mới có thể báo cáo và đóng');
    }

    const attachments = normalizeAttachments(input.attachments ?? []).slice(0, 15);
    const attachmentsJson = attachments as unknown as Prisma.InputJsonValue;

    const updated = await prisma.supportTicket.update({
      where: { id: ticketId },
      data: {
        status: 'closed',
        resolutionReport: input.resolutionReport.trim(),
        resolutionAttachments: attachmentsJson,
        closedAt: new Date(),
        closedById: user.id,
      },
      include: ticketInclude,
    });

    const serialized = serializeTicket(updated);

    const bosses = await prisma.user.findMany({
      where: { systemRole: 'boss', isActive: true, id: { not: user.id } },
      select: { id: true },
    });

    const firstLine = serialized.resolutionReport.split('\n')[0]?.slice(0, 110) ?? '';
    const attachSuffix =
      attachments.length > 0 ? ` · ${attachments.length} tệp đính kèm` : '';
    const body = `${firstLine}${attachSuffix}`;

    await Promise.all(
      bosses.map(async (boss) => {
        emitToRoom(`user:${boss.id}`, 'ticket_updated', { ticketId: serialized.id });
        const notification = await prisma.notification.create({
          data: {
            userId: boss.id,
            type: 'daily_digest',
            title: `${user.fullName} đã báo cáo & đóng ticket ${serialized.code} (${serialized.customerName})`,
            body,
            referenceType: 'task',
            referenceId: 'tickets',
          },
        });
        emitToRoom(`user:${boss.id}`, 'progress_reminder', notification);
      }),
    );

    emitToRoom(`user:${existing.assigneeId}`, 'ticket_updated', { ticketId: serialized.id });
    void cacheInvalidatePrefix('analytics:overview:');

    return serialized;
  }

  async deleteTicket(ticketId: string) {
    const existing = await prisma.supportTicket.findUnique({
      where: { id: ticketId },
      select: { id: true, assigneeId: true, createdBy: true },
    });
    if (!existing) throw new HttpError(404, 'Không tìm thấy ticket');

    await prisma.supportTicket.delete({ where: { id: ticketId } });
    emitToRoom(`user:${existing.assigneeId}`, 'ticket_updated', { ticketId });
    emitToRoom(`user:${existing.createdBy}`, 'ticket_updated', { ticketId });
    void cacheInvalidatePrefix('analytics:overview:');
  }

  async uploadAttachment(user: AuthUser, file: Express.Multer.File): Promise<TicketAttachment> {
    const ext = path.extname(file.filename).toLowerCase();
    const isImage = SAFE_IMAGE_EXTENSIONS.has(ext);
    const ownerPrefix = user.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    const taggedFilename = `tk-${ownerPrefix}-${file.filename}`;
    const oldPath = path.join(uploadDir, file.filename);
    const newPath = path.join(uploadDir, taggedFilename);
    await fs.promises.rename(oldPath, newPath);

    return {
      id: crypto.randomUUID(),
      fileName: file.originalname,
      fileType: isImage ? 'image' : 'file',
      fileSize: file.size,
      url: `${env.publicBaseUrl}/api/tickets/attachments/${taggedFilename}`,
    };
  }

  async getAttachmentFile(user: AuthUser, filename: string) {
    if (!filename || path.basename(filename) !== filename || !filename.startsWith('tk-')) {
      throw new HttpError(400, 'Tên tệp không hợp lệ');
    }

    const ownerPrefix = user.id.replace(/[^a-zA-Z0-9]/g, '').slice(0, 12);
    const isOwnerFile = filename.startsWith(`tk-${ownerPrefix}-`);
    if (user.systemRole !== 'boss' && !isOwnerFile) {
      throw new HttpError(403, 'Bạn không có quyền xem tệp ticket này');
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
}
