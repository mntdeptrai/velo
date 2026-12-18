import fs from 'node:fs';
import path from 'node:path';
import type { MessageType } from '@prisma/client';
import { env } from '../config/env.js';
import { prisma } from '../config/prisma.js';
import {
  decryptMessageContent,
  decryptMessageRecord,
  encryptMessageContent,
} from '../lib/crypto.js';
import { HttpError, type AuthUser } from '../middleware/auth.js';
import { SAFE_IMAGE_EXTENSIONS, uploadDir } from '../middleware/upload.js';
import { emitToRoom } from '../socket/emitter.js';
import { ProjectService } from './project.service.js';

interface AttachmentRow {
  id: string;
  linkedTaskId: string | null;
  content: string;
  messageType: MessageType;
  attachmentUrl: string | null;
  senderId: string;
  sender: { id: string; fullName: string };
  createdAt: Date;
}

function serializeAttachment(msg: AttachmentRow) {
  return {
    id: msg.id,
    taskId: msg.linkedTaskId ?? '',
    fileName: decryptMessageContent(msg.content),
    messageType: msg.messageType,
    attachmentUrl: msg.attachmentUrl ?? '',
    senderId: msg.senderId,
    sender: msg.sender,
    createdAt: msg.createdAt,
  };
}

export class TaskAttachmentService {
  constructor(private readonly projectService: ProjectService) {}

  async listTaskAttachments(user: AuthUser, taskId: string) {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, projectId: true },
    });
    if (!task) {
      throw new HttpError(404, 'Không tìm thấy task');
    }

    await this.projectService.assertAccess(user, task.projectId, false);

    const rows = await prisma.message.findMany({
      where: {
        linkedTaskId: taskId,
        attachmentUrl: { not: null },
      },
      select: {
        id: true,
        linkedTaskId: true,
        content: true,
        messageType: true,
        attachmentUrl: true,
        senderId: true,
        createdAt: true,
        sender: { select: { id: true, fullName: true } },
      },
      orderBy: { createdAt: 'desc' },
      take: 50,
    });

    return rows.map(serializeAttachment);
  }

  async uploadTaskAttachment(user: AuthUser, taskId: string, file: Express.Multer.File) {
    let task: { id: string; projectId: string; assignees: { userId: string }[] } | null = null;
    try {
      task = await prisma.task.findUnique({
        where: { id: taskId },
        select: {
          id: true,
          projectId: true,
          assignees: { select: { userId: true } },
        },
      });
      if (!task) {
        throw new HttpError(404, 'Không tìm thấy task');
      }

      await this.projectService.assertAccess(user, task.projectId, false);

      let canUpload = false;
      try {
        await this.projectService.assertAccess(user, task.projectId, true);
        canUpload = true;
      } catch {
        canUpload = task.assignees.some((a) => a.userId === user.id);
      }
      if (!canUpload) {
        throw new HttpError(403, 'Bạn không có quyền đính kèm báo cáo cho task này');
      }

      const conversation = await prisma.conversation.findUnique({
        where: { projectId: task.projectId },
        select: { id: true },
      });
      if (!conversation) {
        throw new HttpError(404, 'Không tìm thấy phòng trao đổi của dự án');
      }

      const ext = path.extname(file.filename).toLowerCase();
      const isImage = SAFE_IMAGE_EXTENSIONS.has(ext);
      const attachmentUrl = `${env.publicBaseUrl}/api/conversations/${conversation.id}/attachments/${file.filename}`;

      const rawCreated = await prisma.message.create({
        data: {
          conversationId: conversation.id,
          senderId: user.id,
          content: encryptMessageContent(file.originalname),
          messageType: isImage ? 'image' : 'file',
          attachmentUrl,
          linkedTaskId: task.id,
        },
        include: {
          sender: { select: { id: true, fullName: true, avatarUrl: true } },
          linkedTask: {
            select: { id: true, title: true, status: true, priority: true, deadline: true },
          },
          replyTo: {
            select: {
              id: true,
              content: true,
              sender: { select: { id: true, fullName: true } },
            },
          },
          reactions: true,
        },
      });
      const created = decryptMessageRecord(rawCreated);

      await prisma.conversation.update({
        where: { id: conversation.id },
        data: { lastMessageAt: created.createdAt },
      });

      emitToRoom(`conversation:${conversation.id}`, 'new_message', created);
      emitToRoom(`project:${task.projectId}`, 'task_updated', {
        projectId: task.projectId,
        taskId: task.id,
      });

      return serializeAttachment({
        id: created.id,
        linkedTaskId: created.linkedTaskId,
        content: created.content,
        messageType: created.messageType,
        attachmentUrl: created.attachmentUrl,
        senderId: created.senderId,
        sender: { id: created.sender.id, fullName: created.sender.fullName },
        createdAt: created.createdAt,
      });
    } catch (err) {
      await fs.promises.unlink(file.path).catch(() => {});
      throw err;
    }
  }

  async deleteTaskAttachment(user: AuthUser, taskId: string, attachmentId: string) {
    const task = await prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, projectId: true },
    });
    if (!task) {
      throw new HttpError(404, 'Không tìm thấy task');
    }

    await this.projectService.assertAccess(user, task.projectId, false);

    const existing = await prisma.message.findFirst({
      where: {
        id: attachmentId,
        linkedTaskId: taskId,
        attachmentUrl: { not: null },
      },
      select: {
        id: true,
        senderId: true,
        attachmentUrl: true,
      },
    });
    if (!existing) {
      throw new HttpError(404, 'Không tìm thấy tệp báo cáo');
    }

    if (existing.senderId !== user.id) {
      try {
        await this.projectService.assertAccess(user, task.projectId, true);
      } catch {
        throw new HttpError(403, 'Bạn không có quyền xóa tệp báo cáo này');
      }
    }

    await prisma.message.delete({ where: { id: existing.id } });

    if (existing.attachmentUrl) {
      const filename = existing.attachmentUrl.split('/attachments/')[1];
      if (filename && path.basename(filename) === filename) {
        const filePath = path.join(uploadDir, filename);
        await fs.promises.unlink(filePath).catch(() => {});
      }
    }

    emitToRoom(`project:${task.projectId}`, 'task_updated', {
      projectId: task.projectId,
      taskId,
    });
  }
}
