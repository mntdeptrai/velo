import type { ProjectStage, TaskAssigneeRole, TaskPriority, TaskStatus } from '@prisma/client';
import { prisma } from '../config/prisma.js';
import { cacheInvalidatePrefix } from '../config/redis.js';
import { HttpError, type AuthUser } from '../middleware/auth.js';
import { emitToRoom } from '../socket/emitter.js';
import { computeProjectProgress } from './progress.js';
import { ProjectService } from './project.service.js';

const taskInclude = {
  project: { select: { id: true, code: true, name: true } },
  assignees: {
    include: {
      user: { select: { id: true, fullName: true, email: true, avatarUrl: true } },
    },
  },
} as const;

function serializeTask<T extends { project?: { code: string; name: string } | null }>(task: T) {
  const { project, ...rest } = task;
  return {
    ...rest,
    projectCode: project?.code,
    projectName: project?.name,
  };
}

export class TaskService {
  constructor(private readonly projectService: ProjectService) {}

  async recalculateProjectProgress(projectId: string): Promise<number> {
    const tasks = await prisma.task.findMany({
      where: { projectId },
      select: { estimateHours: true, progressPercent: true, status: true },
    });
    const progressPercent = computeProjectProgress(tasks);
    await prisma.project.update({
      where: { id: projectId },
      data: { progressPercent },
    });
    return progressPercent;
  }

  async listProjectTasks(user: AuthUser, projectId: string) {
    await this.projectService.assertAccess(user, projectId, false);
    const rows = await prisma.task.findMany({
      where: { projectId },
      include: taskInclude,
      orderBy: [{ createdAt: 'desc' }],
      take: 300,
    });
    return rows.map(serializeTask);
  }

  async listMyTasks(
    user: AuthUser,
    filters: { priority?: TaskPriority; status?: TaskStatus },
  ) {
    const rows = await prisma.task.findMany({
      where: {
        assignees: { some: { userId: user.id } },
        ...(user.systemRole !== 'boss'
          ? { project: { members: { some: { userId: user.id } } } }
          : {}),
        ...(filters.priority ? { priority: filters.priority } : {}),
        ...(filters.status ? { status: filters.status } : {}),
      },
      include: taskInclude,
      orderBy: [{ deadline: 'asc' }, { createdAt: 'desc' }],
      take: 300,
    });
    return rows.map(serializeTask);
  }

  async createTask(
    user: AuthUser,
    projectId: string,
    input: {
      stage: ProjectStage;
      title: string;
      description?: string;
      priority: TaskPriority;
      estimateHours: number;
      deadline?: string | null;
      assignees: { userId: string; role: TaskAssigneeRole }[];
    },
  ) {
    await this.projectService.assertAccess(user, projectId, true);

    const dedupedMap = new Map<string, { userId: string; role: TaskAssigneeRole }>();
    for (const a of input.assignees) {
      dedupedMap.set(`${a.userId}:${a.role}`, a);
    }
    const assignees = Array.from(dedupedMap.values());
    const uniqueUserIds = Array.from(new Set(assignees.map((a) => a.userId)));

    if (uniqueUserIds.length > 0) {
      const validUsers = await prisma.user.findMany({
        where: {
          id: { in: uniqueUserIds },
          isActive: true,
          OR: [
            { systemRole: 'boss' },
            { projectMemberships: { some: { projectId } } },
          ],
        },
        select: { id: true },
      });
      if (validUsers.length !== uniqueUserIds.length) {
        throw new HttpError(400, 'Người được giao không thuộc dự án này');
      }
    }

    const created = await prisma.task.create({
      data: {
        projectId,
        stage: input.stage,
        title: input.title.trim(),
        description: input.description?.trim() || null,
        priority: input.priority,
        estimateHours: input.estimateHours,
        deadline: input.deadline ? new Date(input.deadline) : null,
        createdBy: user.id,
        assignees: {
          create: assignees.map((a) => ({ userId: a.userId, role: a.role })),
        },
      },
      include: taskInclude,
    });

    const serialized = serializeTask(created);
    await this.recalculateProjectProgress(projectId);

    const notifyIds = uniqueUserIds.filter((assigneeId) => assigneeId !== user.id);
    await Promise.all(
      notifyIds.map(async (assigneeId) => {
        const notification = await prisma.notification.create({
          data: {
            userId: assigneeId,
            type: 'task_assigned',
            title: 'Bạn được giao task mới',
            body: `${serialized.title} (${serialized.projectCode ?? ''})`,
            referenceType: 'task',
            referenceId: serialized.id,
          },
        });
        emitToRoom(`user:${assigneeId}`, 'task_assigned', { task: serialized });
        emitToRoom(`user:${assigneeId}`, 'progress_reminder', notification);
      }),
    );

    emitToRoom(`project:${projectId}`, 'task_updated', { projectId, taskId: serialized.id });
    void cacheInvalidatePrefix('analytics:overview:');
    return serialized;
  }

  async updateTask(
    user: AuthUser,
    taskId: string,
    input: {
      title?: string;
      description?: string | null;
      stage?: ProjectStage;
      priority?: TaskPriority;
      status?: TaskStatus;
      estimateHours?: number;
      progressPercent?: number;
      deadline?: string | null;
    },
  ) {
    const existing = await prisma.task.findUnique({
      where: { id: taskId },
      include: { assignees: { select: { userId: true } } },
    });
    if (!existing) throw new HttpError(404, 'Không tìm thấy task');

    await this.projectService.assertAccess(user, existing.projectId, false);

    let isManager = false;
    try {
      await this.projectService.assertAccess(user, existing.projectId, true);
      isManager = true;
    } catch {
      const assigned = existing.assignees.some((a) => a.userId === user.id);
      if (!assigned) throw new HttpError(403, 'Bạn không có quyền cập nhật task này');
    }

    const nextStatus = input.status ?? existing.status;
    const nextProgress =
      nextStatus === 'done'
        ? 100
        : input.progressPercent !== undefined
          ? Math.min(100, Math.max(0, input.progressPercent))
          : existing.progressPercent;

    const updated = await prisma.task.update({
      where: { id: taskId },
      data: {
        status: nextStatus,
        progressPercent: nextProgress,
        ...(isManager && input.title !== undefined ? { title: input.title.trim() } : {}),
        ...(isManager && input.description !== undefined ? { description: input.description } : {}),
        ...(isManager && input.stage !== undefined ? { stage: input.stage } : {}),
        ...(isManager && input.priority !== undefined ? { priority: input.priority } : {}),
        ...(isManager && input.estimateHours !== undefined
          ? { estimateHours: input.estimateHours }
          : {}),
        ...(isManager && input.deadline !== undefined
          ? { deadline: input.deadline ? new Date(input.deadline) : null }
          : {}),
      },
      include: taskInclude,
    });

    await this.recalculateProjectProgress(existing.projectId);
    emitToRoom(`project:${existing.projectId}`, 'task_updated', {
      projectId: existing.projectId,
      taskId: updated.id,
    });
    void cacheInvalidatePrefix('analytics:overview:');

    return serializeTask(updated);
  }

  async deleteTask(user: AuthUser, taskId: string) {
    const existing = await prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, projectId: true },
    });
    if (!existing) throw new HttpError(404, 'Không tìm thấy task');
    await this.projectService.assertAccess(user, existing.projectId, true);

    await prisma.task.delete({ where: { id: taskId } });
    await this.recalculateProjectProgress(existing.projectId);
    emitToRoom(`project:${existing.projectId}`, 'task_updated', {
      projectId: existing.projectId,
      taskId,
    });
    void cacheInvalidatePrefix('analytics:overview:');
  }
}
