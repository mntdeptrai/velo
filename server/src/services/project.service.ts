import type { Prisma, ProjectRole, ProjectStage } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { cacheInvalidatePrefix } from '../config/redis.js';
import { HttpError, type AuthUser } from '../middleware/auth.js';
import { emitToRoom, syncUserRoomMembership } from '../socket/emitter.js';

const STAGE_LABELS: Record<ProjectStage, string> = {
  survey: 'Khảo sát',
  quotation: 'Báo giá',
  implementation: 'Triển khai',
  testing: 'Kiểm thử',
  review: 'Review',
  completed: 'Hoàn thành',
};

export const projectInclude = {
  conversation: { select: { id: true } },
  members: {
    include: {
      user: {
        select: { id: true, fullName: true, email: true, avatarUrl: true, systemRole: true },
      },
    },
    orderBy: [{ projectRole: 'asc' }, { joinedAt: 'asc' }],
  },
} satisfies Prisma.ProjectInclude;

function serializeProject<
  T extends { conversation?: { id: string } | null },
>(project: T) {
  const { conversation, ...rest } = project;
  return {
    ...rest,
    conversationId: conversation?.id,
  };
}

export class ProjectService {
  async assertAccess(user: AuthUser, projectId: string, requireManager = false) {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: {
        conversation: { select: { id: true } },
        members: { where: { userId: user.id }, select: { projectRole: true } },
      },
    });
    if (!project) throw new HttpError(404, 'Không tìm thấy dự án');

    if (user.systemRole === 'boss') return project;

    const membership = project.members[0];
    if (!membership) throw new HttpError(403, 'Bạn không thuộc dự án này');
    if (requireManager && membership.projectRole !== 'lead') {
      throw new HttpError(403, 'Chỉ Boss hoặc Project Lead của dự án mới có quyền này');
    }
    return project;
  }

  async listProjects(user: AuthUser) {
    const where =
      user.systemRole === 'boss' ? {} : { members: { some: { userId: user.id } } };
    const rows = await prisma.project.findMany({
      where,
      include: projectInclude,
      orderBy: [{ updatedAt: 'desc' }],
      take: 200,
    });
    return rows.map(serializeProject);
  }

  async getProject(user: AuthUser, projectId: string) {
    await this.assertAccess(user, projectId, false);
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: projectInclude,
    });
    if (!project) throw new HttpError(404, 'Không tìm thấy dự án');
    return serializeProject(project);
  }

  async createProject(
    creator: AuthUser,
    input: {
      code?: string;
      name: string;
      clientName: string;
      description?: string;
      deadline?: string | null;
    },
  ) {
    let code = input.code?.trim().toUpperCase() || '';
    if (!code) {
      const allCodes = await prisma.project.findMany({ select: { code: true } });
      let maxNum = 0;
      for (const row of allCodes) {
        const match = /^PRJ-(\d+)$/i.exec(row.code.trim());
        if (match) {
          const num = Number(match[1]);
          if (!Number.isNaN(num) && num > maxNum) maxNum = num;
        }
      }
      code = `PRJ-${String(maxNum + 1).padStart(2, '0')}`;
    }
    const existing = await prisma.project.findUnique({ where: { code }, select: { id: true } });
    if (existing) throw new HttpError(409, 'Mã dự án đã tồn tại');

    const created = await prisma.project.create({
      data: {
        code,
        name: input.name.trim(),
        clientName: input.clientName.trim(),
        description: input.description?.trim() || null,
        deadline: input.deadline ? new Date(input.deadline) : null,
        createdBy: creator.id,
        members: {
          create: {
            userId: creator.id,
            projectRole: 'lead',
            addedBy: creator.id,
          },
        },
        stageLogs: {
          create: {
            fromStage: null,
            toStage: 'survey',
            changedBy: creator.id,
            note: 'Khởi tạo dự án',
          },
        },
        conversation: {
          create: {
            type: 'project',
            participants: {
              create: { userId: creator.id },
            },
          },
        },
      },
      include: projectInclude,
    });

    const bosses = await prisma.user.findMany({
      where: { systemRole: 'boss', isActive: true },
      select: { id: true },
    });
    const syncIds = new Set<string>([creator.id, ...bosses.map((b) => b.id)]);
    for (const uid of syncIds) {
      syncUserRoomMembership(uid, `project:${created.id}`, 'join');
      if (created.conversation) {
        syncUserRoomMembership(uid, `conversation:${created.conversation.id}`, 'join');
      }
    }

    void cacheInvalidatePrefix('analytics:overview:');
    return serializeProject(created);
  }

  async updateProject(
    user: AuthUser,
    projectId: string,
    input: {
      name?: string;
      clientName?: string;
      description?: string | null;
      deadline?: string | null;
    },
  ) {
    await this.assertAccess(user, projectId, true);
    const updated = await prisma.project.update({
      where: { id: projectId },
      data: {
        ...(input.name !== undefined ? { name: input.name.trim() } : {}),
        ...(input.clientName !== undefined ? { clientName: input.clientName.trim() } : {}),
        ...(input.description !== undefined ? { description: input.description } : {}),
        ...(input.deadline !== undefined
          ? { deadline: input.deadline ? new Date(input.deadline) : null }
          : {}),
      },
      include: projectInclude,
    });
    void cacheInvalidatePrefix('analytics:overview:');
    return serializeProject(updated);
  }

  async deleteProject(projectId: string) {
    await prisma.project.delete({ where: { id: projectId } });
    emitToRoom(`project:${projectId}`, 'project_deleted', { projectId });
    void cacheInvalidatePrefix('analytics:overview:');
  }

  async addMember(
    actor: AuthUser,
    projectId: string,
    userId: string,
    projectRole: ProjectRole,
  ) {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: { conversation: { select: { id: true } } },
    });
    if (!project) throw new HttpError(404, 'Không tìm thấy dự án');

    const existingMembership = await prisma.projectMember.findUnique({
      where: { projectId_userId: { projectId, userId } },
      select: { id: true },
    });

    await prisma.$transaction(async (tx) => {
      await tx.projectMember.upsert({
        where: { projectId_userId: { projectId, userId } },
        create: { projectId, userId, projectRole, addedBy: actor.id },
        update: { projectRole },
      });

      if (project.conversation) {
        await tx.conversationParticipant.upsert({
          where: {
            conversationId_userId: { conversationId: project.conversation.id, userId },
          },
          create: { conversationId: project.conversation.id, userId },
          update: {},
        });
      }
    });

    syncUserRoomMembership(userId, `project:${projectId}`, 'join');
    if (project.conversation) {
      syncUserRoomMembership(userId, `conversation:${project.conversation.id}`, 'join');
    }

    if (!existingMembership && userId !== actor.id) {
      const roleLabel = projectRole === 'lead' ? 'Project Lead' : 'Thành viên';
      const notification = await prisma.notification.create({
        data: {
          userId,
          type: 'stage_changed',
          title: `Bạn được thêm vào dự án ${project.code}`,
          body: `${actor.fullName} đã thêm bạn vào dự án ${project.name} (${roleLabel})`,
          referenceType: 'project',
          referenceId: projectId,
        },
      });
      emitToRoom(`user:${userId}`, 'progress_reminder', notification);
    }

    const updated = await prisma.project.findUnique({
      where: { id: projectId },
      include: projectInclude,
    });
    void cacheInvalidatePrefix('analytics:overview:');
    return serializeProject(updated!);
  }

  async updateMemberRole(projectId: string, userId: string, projectRole: ProjectRole) {
    await prisma.projectMember.update({
      where: { projectId_userId: { projectId, userId } },
      data: { projectRole },
    });
    const updated = await prisma.project.findUnique({
      where: { id: projectId },
      include: projectInclude,
    });
    if (!updated) throw new HttpError(404, 'Không tìm thấy dự án');
    return serializeProject(updated);
  }

  async removeMember(projectId: string, userId: string) {
    const project = await prisma.project.findUnique({
      where: { id: projectId },
      include: { conversation: { select: { id: true } } },
    });
    if (!project) throw new HttpError(404, 'Không tìm thấy dự án');

    await prisma.$transaction(async (tx) => {
      await tx.projectMember.deleteMany({ where: { projectId, userId } });
      await tx.taskAssignee.deleteMany({ where: { userId, task: { projectId } } });
      if (project.conversation) {
        await tx.conversationParticipant.deleteMany({
          where: { conversationId: project.conversation.id, userId },
        });
      }
    });

    syncUserRoomMembership(userId, `project:${projectId}`, 'leave');
    if (project.conversation) {
      syncUserRoomMembership(userId, `conversation:${project.conversation.id}`, 'leave');
    }

    const updated = await prisma.project.findUnique({
      where: { id: projectId },
      include: projectInclude,
    });
    void cacheInvalidatePrefix('analytics:overview:');
    return serializeProject(updated!);
  }

  async transitionStage(
    user: AuthUser,
    projectId: string,
    toStage: ProjectStage,
    note?: string,
  ) {
    const project = await this.assertAccess(user, projectId, true);
    if (project.currentStage === toStage) {
      throw new HttpError(400, 'Dự án đang ở giai đoạn này');
    }

    const updated = await prisma.$transaction(async (tx) => {
      await tx.projectStageLog.create({
        data: {
          projectId,
          fromStage: project.currentStage,
          toStage,
          changedBy: user.id,
          note: note?.trim() || null,
        },
      });
      return tx.project.update({
        where: { id: projectId },
        data: { currentStage: toStage },
        include: projectInclude,
      });
    });

    emitToRoom(`project:${projectId}`, 'project_stage_updated', {
      projectId,
      currentStage: updated.currentStage,
      progressPercent: updated.progressPercent,
    });

    const memberIds = updated.members.map((m) => m.userId);
    const activeRecipients = await prisma.user.findMany({
      where: {
        isActive: true,
        id: { not: user.id },
        OR: [{ systemRole: 'boss' }, { id: { in: memberIds } }],
      },
      select: { id: true },
    });
    const recipients = activeRecipients.map((r) => r.id);

    const fromLabel = STAGE_LABELS[project.currentStage];
    const toLabel = STAGE_LABELS[toStage];
    const noteSuffix = note?.trim() ? ` — ${note.trim()}` : '';
    const title = `Dự án ${updated.code} chuyển sang ${toLabel}`;
    const body = `${user.fullName} đã chuyển ${updated.name} từ ${fromLabel} sang ${toLabel}${noteSuffix}`;

    await Promise.all(
      recipients.map(async (recipientId) => {
        const notification = await prisma.notification.create({
          data: {
            userId: recipientId,
            type: 'stage_changed',
            title,
            body,
            referenceType: 'project',
            referenceId: projectId,
          },
        });
        emitToRoom(`user:${recipientId}`, 'progress_reminder', notification);
      }),
    );

    void cacheInvalidatePrefix('analytics:overview:');

    return serializeProject(updated);
  }

  async listStageLogs(user: AuthUser, projectId: string) {
    await this.assertAccess(user, projectId, false);
    return prisma.projectStageLog.findMany({
      where: { projectId },
      include: { changedByUser: { select: { id: true, fullName: true } } },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }
}
