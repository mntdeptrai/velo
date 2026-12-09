import type { Request, Response } from 'express';
import { z } from 'zod';
import type { TaskPriority, TaskStatus } from '@prisma/client';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { TaskService } from '../services/task.service.js';

const stageEnum = z.enum([
  'survey',
  'quotation',
  'implementation',
  'testing',
  'review',
  'completed',
]);
const priorityEnum = z.enum(['low', 'medium', 'high', 'urgent']);
const statusEnum = z.enum(['todo', 'in_progress', 'review', 'done']);

const createTaskSchema = z.object({
  stage: stageEnum,
  title: z.string().trim().min(1).max(300),
  description: z.string().max(4000).optional(),
  priority: priorityEnum.default('medium'),
  estimateHours: z.number().min(0).max(10000).default(0),
  deadline: z.string().datetime().nullable().optional(),
  assignees: z
    .array(
      z.object({
        userId: z.string().uuid(),
        role: z.enum(['owner', 'collaborator', 'reviewer']).default('owner'),
      }),
    )
    .min(1),
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1).max(300).optional(),
  description: z.string().max(4000).nullable().optional(),
  stage: stageEnum.optional(),
  priority: priorityEnum.optional(),
  status: statusEnum.optional(),
  estimateHours: z.number().min(0).max(10000).optional(),
  progressPercent: z.number().int().min(0).max(100).optional(),
  deadline: z.string().datetime().nullable().optional(),
});

export class TaskController {
  constructor(private readonly taskService: TaskService) {}

  listByProject = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const tasks = await this.taskService.listProjectTasks(authReq.user, String(req.params.id));
    res.json({ data: tasks });
  };

  listMine = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const priority =
      typeof req.query.priority === 'string'
        ? (priorityEnum.parse(req.query.priority) as TaskPriority)
        : undefined;
    const status =
      typeof req.query.status === 'string'
        ? (statusEnum.parse(req.query.status) as TaskStatus)
        : undefined;
    const tasks = await this.taskService.listMyTasks(authReq.user, { priority, status });
    res.json({ data: tasks });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = createTaskSchema.parse(req.body);
    const created = await this.taskService.createTask(authReq.user, String(req.params.id), payload);
    res.status(201).json({ data: created });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = updateTaskSchema.parse(req.body);
    const updated = await this.taskService.updateTask(authReq.user, String(req.params.id), payload);
    res.json({ data: updated });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    await this.taskService.deleteTask(authReq.user, String(req.params.id));
    res.status(204).send();
  };
}
