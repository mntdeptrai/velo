import fs from 'node:fs';
import path from 'node:path';
import { Prisma, type MessageType, type ProjectStage, type TaskPriority } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import {
  decryptMessageContent,
  decryptMessageRecord,
  encryptMessageContent,
} from '../lib/crypto.js';
import { HttpError, type AuthUser } from '../middleware/auth.js';
import { SAFE_IMAGE_EXTENSIONS, uploadDir } from '../middleware/upload.js';
import { emitToRoom, syncUserRoomMembership } from '../socket/emitter.js';
import { ProjectService } from './project.service.js';
import { TaskService } from './task.service.js';

const messageInclude = {
  sender: { select: { id: true, fullName: true, avatarUrl: true } },
  linkedTask: {
    select: { id: true, title: true, status: true, priority: true, deadline: true },
  },
  replyTo: {
    select: {
      id: true,
      content: true,
      sender: { select: { id: true, fullName: true, avatarUrl: true } },
    },
  },
  reactions: true,
} as const;

export class ChatService {
  constructor(
    private readonly projectService: ProjectService,
    private readonly taskService: TaskService,
  ) {}

  async assertConversationAccess(user: AuthUser, conversationId: string) {
    const conversation = await prisma.conversation.findUnique({
      where: { id: conversationId },
      include: { participants: { where: { userId: user.id }, select: { id: true } } },
    });
    if (!conversation) throw new HttpError(404, 'Không tìm thấy phòng chat');

    if (user.systemRole === 'boss' && conversation.type === 'project') {
      return conversation;
    }

    if (conversation.participants.length === 0) {
      throw new HttpError(403, 'Bạn không thuộc phòng chat này');
    }
    return conversation;
  }

  async listConversations(user: AuthUser) {
    const where =
      user.systemRole === 'boss'
        ? {
            OR: [
              { type: 'project' as const },
              { participants: { some: { userId: user.id } } },
            ],
          }
        : { participants: { some: { userId: user.id } } };

    const conversations = await prisma.conversation.findMany({
      where,
      include: {
        participants: {
          include: {
            user: {
              select: { id: true, fullName: true, email: true, avatarUrl: true, systemRole: true },
            },
          },
        },
      },
      orderBy: [{ lastMessageAt: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });

    if (conversations.length === 0) return [];

    const conversationIds = conversations.map((c) => c.id);
    const unreadRows = await prisma.$queryRaw<{ conversationId: string; unreadCount: number }[]>`
      SELECT m.conversation_id AS "conversationId", COUNT(*)::int AS "unreadCount"
      FROM messages m
      LEFT JOIN conversation_participants cp
        ON cp.conversation_id = m.conversation_id AND cp.user_id = ${user.id}
      LEFT JOIN messages rm
        ON rm.id = cp.last_read_message_id
      WHERE m.conversation_id IN (${Prisma.join(conversationIds)})
        AND m.sender_id <> ${user.id}
        AND (
          rm.id IS NULL
          OR m.created_at > rm.created_at
          OR (m.created_at = rm.created_at AND m.id <> rm.id)
        )
      GROUP BY m.conversation_id
    `;
    const unreadMap = new Map(unreadRows.map((r) => [r.conversationId, Number(r.unreadCount)]));

    return conversations.map((c) => ({
      ...c,
      unreadCount: unreadMap.get(c.id) ?? 0,
    }));
  }

  async openDirectConversation(user: AuthUser, targetUserId: string) {
    if (user.id === targetUserId) {
      throw new HttpError(400, 'Không thể tự tạo phòng chat 1-1 với chính mình');
    }

    const targetUser = await prisma.user.findUnique({
      where: { id: targetUserId },
      select: { id: true, isActive: true },
    });
    if (!targetUser || !targetUser.isActive) {
      throw new HttpError(404, 'Không tìm thấy nhân sự hoạt động');
    }

    const existing = await prisma.conversation.findFirst({
      where: {
        type: 'direct',
        AND: [
          { participants: { some: { userId: user.id } } },
          { participants: { some: { userId: targetUserId } } },
        ],
      },
      include: {
        participants: {
          include: {
            user: {
              select: { id: true, fullName: true, email: true, avatarUrl: true, systemRole: true },
            },
          },
        },
      },
    });
    if (existing) return existing;

    const created = await prisma.conversation.create({
      data: {
        type: 'direct',
        participants: {
          create: [{ userId: user.id }, { userId: targetUserId }],
        },
      },
      include: {
        participants: {
          include: {
            user: {
              select: { id: true, fullName: true, email: true, avatarUrl: true, systemRole: true },
            },
          },
        },
      },
    });

    syncUserRoomMembership(user.id, `conversation:${created.id}`, 'join');
    syncUserRoomMembership(targetUserId, `conversation:${created.id}`, 'join');
    return created;
  }

  async listMessages(user: AuthUser, conversationId: string, cursor?: string) {
    await this.assertConversationAccess(user, conversationId);
    const take = 50;
    const rows = await prisma.message.findMany({
      where: { conversationId },
      include: messageInclude,
      orderBy: { createdAt: 'desc' },
      take: take + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
    });

    const hasMore = rows.length > take;
    const items = (hasMore ? rows.slice(0, take) : rows).reverse().map(decryptMessageRecord);
    return {
      items,
      nextCursor: hasMore ? rows[take].id : null,
    };
  }

  async sendMessage(
    user: AuthUser,
    conversationId: string,
    input: {
      content: string;
      messageType?: MessageType;
      attachmentUrl?: string | null;
      replyToId?: string | null;
    },
  ) {
    const conversation = await this.assertConversationAccess(user, conversationId);

    if (input.replyToId) {
      const replyTarget = await prisma.message.findFirst({
        where: { id: input.replyToId, conversationId },
        select: { id: true },
      });
      if (!replyTarget) {
        throw new HttpError(400, 'Tin nhắn trích dẫn không thuộc phòng chat này');
      }
    }

    const plainContent = input.content.trim();
    const rawMessage = await prisma.message.create({
      data: {
        conversationId,
        senderId: user.id,
        content: encryptMessageContent(plainContent),
        messageType: input.messageType ?? 'text',
        attachmentUrl: input.attachmentUrl ?? null,
        replyToId: input.replyToId ?? null,
      },
      include: messageInclude,
    });
    const message = decryptMessageRecord(rawMessage);

    await Promise.all([
      prisma.conversation.update({
        where: { id: conversationId },
        data: { lastMessageAt: message.createdAt },
      }),
      prisma.conversationParticipant.upsert({
        where: { conversationId_userId: { conversationId, userId: user.id } },
        update: { lastReadMessageId: message.id },
        create: { conversationId, userId: user.id, lastReadMessageId: message.id },
      }),
    ]);

    emitToRoom(`conversation:${conversationId}`, 'new_message', message);
    emitToRoom(`user:${user.id}`, 'messages_read', {
      conversationId,
      userId: user.id,
      lastReadMessageId: message.id,
    });

    if (input.content.includes('@')) {
      const participants = await prisma.conversationParticipant.findMany({
        where: { conversationId, userId: { not: user.id } },
        select: {
          userId: true,
          user: { select: { email: true, fullName: true, isActive: true } },
        },
      });
      const contentLower = input.content.toLowerCase();
      const mentionMatches = Array.from(input.content.matchAll(/@([a-zA-Z0-9._-]+)/g)).map((m) =>
        m[1].toLowerCase(),
      );
      const hasAll =
        conversation.type === 'project' && /(?:^|\s)@all(?=\s|$|[.,!?:;])/i.test(input.content);
      const tokenSet = new Set(mentionMatches);
      const targetIds = participants
        .filter((p) => {
          if (!p.user.isActive) return false;
          if (hasAll) return true;
          const nameToken = `@${p.user.fullName.trim().toLowerCase()}`;
          return contentLower.includes(nameToken) || tokenSet.has(p.user.email.toLowerCase());
        })
        .map((p) => p.userId);

      if (targetIds.length > 0) {
        const refType = conversation.projectId ? 'project' : 'message';
        const refId = conversation.projectId ?? conversationId;
        const notifications = await Promise.all(
          targetIds.map((targetId) =>
            prisma.notification.create({
              data: {
                userId: targetId,
                type: 'mention',
                title: `${user.fullName} đã nhắc đến bạn`,
                body: message.content.slice(0, 140),
                referenceType: refType,
                referenceId: refId,
              },
            }),
          ),
        );
        for (const notification of notifications) {
          emitToRoom(`user:${notification.userId}`, 'progress_reminder', notification);
        }
      }
    }

    return message;
  }

  async uploadAttachment(
    user: AuthUser,
    conversationId: string,
    file: Express.Multer.File,
    caption?: string,
  ) {
    const ext = path.extname(file.filename).toLowerCase();
    const isImage = SAFE_IMAGE_EXTENSIONS.has(ext);
    const attachmentUrl = `${env.publicBaseUrl}/api/conversations/${conversationId}/attachments/${file.filename}`;
    return this.sendMessage(user, conversationId, {
      content: caption?.trim() || file.originalname,
      messageType: isImage ? 'image' : 'file',
      attachmentUrl,
    });
  }

  async getAttachmentFile(user: AuthUser, conversationId: string, filename: string) {
    await this.assertConversationAccess(user, conversationId);
    if (!filename || path.basename(filename) !== filename) {
      throw new HttpError(400, 'Tên tệp không hợp lệ');
    }

    const message = await prisma.message.findFirst({
      where: {
        conversationId,
        attachmentUrl: { endsWith: `/attachments/${filename}` },
      },
      select: { id: true },
    });
    if (!message) {
      throw new HttpError(404, 'Không tìm thấy tệp đính kèm');
    }

    const filePath = path.join(uploadDir, filename);
    if (!fs.existsSync(filePath)) {
      throw new HttpError(410, 'Tệp đã hết hạn trên máy chủ');
    }

    const ext = path.extname(filename).toLowerCase();
    return {
      filePath,
      isSafeImage: SAFE_IMAGE_EXTENSIONS.has(ext),
    };
  }

  async markRead(user: AuthUser, conversationId: string, lastReadMessageId: string) {
    await this.assertConversationAccess(user, conversationId);
    await prisma.conversationParticipant.upsert({
      where: { conversationId_userId: { conversationId, userId: user.id } },
      update: { lastReadMessageId },
      create: { conversationId, userId: user.id, lastReadMessageId },
    });
    const readPayload = {
      conversationId,
      userId: user.id,
      lastReadMessageId,
    };
    emitToRoom(`conversation:${conversationId}`, 'messages_read', readPayload);
    emitToRoom(`user:${user.id}`, 'messages_read', readPayload);
  }

  async toggleReaction(user: AuthUser, messageId: string, emoji: string) {
    const msg = await prisma.message.findUnique({
      where: { id: messageId },
      select: { id: true, conversationId: true, messageType: true },
    });
    if (!msg) throw new HttpError(404, 'Không tìm thấy tin nhắn');
    if (msg.messageType === 'system') {
      throw new HttpError(400, 'Không thể thả cảm xúc cho tin nhắn đã thu hồi');
    }
    await this.assertConversationAccess(user, msg.conversationId);

    const existing = await prisma.messageReaction.findUnique({
      where: { messageId_userId_emoji: { messageId, userId: user.id, emoji } },
    });
    if (existing) {
      await prisma.messageReaction.delete({ where: { id: existing.id } });
    } else {
      await prisma.messageReaction.create({
        data: { messageId, userId: user.id, emoji },
      });
    }

    const updated = await prisma.message.findUnique({
      where: { id: messageId },
      include: messageInclude,
    });
    const decrypted = decryptMessageRecord(updated!);
    emitToRoom(`conversation:${msg.conversationId}`, 'message_reaction_updated', decrypted);
    return decrypted;
  }

  async togglePin(user: AuthUser, messageId: string) {
    const msg = await prisma.message.findUnique({
      where: { id: messageId },
      include: { conversation: { select: { id: true, projectId: true } } },
    });
    if (!msg || !msg.conversation.projectId) {
      throw new HttpError(400, 'Chỉ ghim được tin nhắn trong phòng dự án');
    }
    if (msg.messageType === 'system') {
      throw new HttpError(400, 'Không thể ghim tin nhắn đã thu hồi');
    }
    await this.projectService.assertAccess(user, msg.conversation.projectId, true);

    const updated = await prisma.message.update({
      where: { id: messageId },
      data: { isPinned: !msg.isPinned },
      include: messageInclude,
    });
    const decrypted = decryptMessageRecord(updated);
    emitToRoom(`conversation:${msg.conversationId}`, 'message_reaction_updated', decrypted);
    return decrypted;
  }

  async recallMessage(user: AuthUser, messageId: string) {
    const msg = await prisma.message.findUnique({
      where: { id: messageId },
      select: {
        id: true,
        conversationId: true,
        senderId: true,
        messageType: true,
        attachmentUrl: true,
      },
    });
    if (!msg) throw new HttpError(404, 'Không tìm thấy tin nhắn');
    await this.assertConversationAccess(user, msg.conversationId);

    if (msg.senderId !== user.id) {
      throw new HttpError(403, 'Bạn chỉ có thể thu hồi tin nhắn của chính mình');
    }
    if (msg.messageType === 'system') {
      throw new HttpError(400, 'Tin nhắn này đã được thu hồi trước đó');
    }
    if (msg.messageType === 'task_card') {
      throw new HttpError(400, 'Không thể thu hồi thẻ giao việc');
    }

    if (msg.attachmentUrl) {
      const marker = '/attachments/';
      const idx = msg.attachmentUrl.lastIndexOf(marker);
      if (idx !== -1) {
        const filename = path.basename(msg.attachmentUrl.slice(idx + marker.length));
        if (filename) {
          const filePath = path.join(uploadDir, filename);
          void fs.promises.unlink(filePath).catch(() => {});
        }
      }
    }

    await prisma.messageReaction.deleteMany({ where: { messageId } });

    const updated = await prisma.message.update({
      where: { id: messageId },
      data: {
        content: encryptMessageContent('Tin nhắn đã được thu hồi'),
        messageType: 'system',
        attachmentUrl: null,
        isPinned: false,
      },
      include: messageInclude,
    });

    const decrypted = decryptMessageRecord(updated);
    emitToRoom(`conversation:${msg.conversationId}`, 'message_reaction_updated', decrypted);
    return decrypted;
  }

  async convertMessageToTask(
    user: AuthUser,
    messageId: string,
    input: {
      stage: ProjectStage;
      title: string;
      priority: TaskPriority;
      estimateHours: number;
      deadline?: string | null;
      ownerId: string;
    },
  ) {
    const msg = await prisma.message.findUnique({
      where: { id: messageId },
      include: { conversation: { select: { id: true, projectId: true } } },
    });
    if (!msg || !msg.conversation.projectId) {
      throw new HttpError(400, 'Chỉ chuyển thành task được từ phòng chat dự án');
    }
    if (msg.messageType === 'system') {
      throw new HttpError(400, 'Không thể chuyển tin nhắn đã thu hồi thành task');
    }

    const task = await this.taskService.createTask(user, msg.conversation.projectId, {
      stage: input.stage,
      title: input.title,
      description: decryptMessageContent(msg.content),
      priority: input.priority,
      estimateHours: input.estimateHours,
      deadline: input.deadline,
      assignees: [{ userId: input.ownerId, role: 'owner' }],
    });

    const rawCardMessage = await prisma.message.create({
      data: {
        conversationId: msg.conversationId,
        senderId: user.id,
        content: encryptMessageContent(`Đã giao thành task: ${task.title}`),
        messageType: 'task_card',
        linkedTaskId: task.id,
        replyToId: msg.id,
      },
      include: messageInclude,
    });
    const cardMessage = decryptMessageRecord(rawCardMessage);

    await prisma.conversation.update({
      where: { id: msg.conversationId },
      data: { lastMessageAt: cardMessage.createdAt },
    });

    emitToRoom(`conversation:${msg.conversationId}`, 'new_message', cardMessage);
    return { task, message: cardMessage };
  }
}
