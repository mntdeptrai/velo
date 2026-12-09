import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { ProjectService } from '../services/project.service.js';

const stageEnum = z.enum([
  'survey',
  'quotation',
  'implementation',
  'testing',
  'review',
  'completed',
]);

const createProjectSchema = z.object({
  code: z.string().trim().max(32).optional(),
  name: z.string().trim().min(1).max(200),
  clientName: z.string().trim().min(1).max(200),
  description: z.string().max(4000).optional(),
  deadline: z.string().datetime().nullable().optional(),
});

const updateProjectSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  clientName: z.string().trim().min(1).max(200).optional(),
  description: z.string().max(4000).nullable().optional(),
  deadline: z.string().datetime().nullable().optional(),
});

const transitionStageSchema = z.object({
  toStage: stageEnum,
  note: z.string().max(1000).optional(),
});

export class ProjectController {
  constructor(private readonly projectService: ProjectService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const projects = await this.projectService.listProjects(authReq.user);
    res.json({ data: projects });
  };

  getById = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const project = await this.projectService.getProject(authReq.user, String(req.params.id));
    res.json({ data: project });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = createProjectSchema.parse(req.body);
    const created = await this.projectService.createProject(authReq.user, payload);
    res.status(201).json({ data: created });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = updateProjectSchema.parse(req.body);
    const updated = await this.projectService.updateProject(
      authReq.user,
      String(req.params.id),
      payload,
    );
    res.json({ data: updated });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    await this.projectService.deleteProject(String(req.params.id));
    res.status(204).send();
  };

  updateStage = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = transitionStageSchema.parse(req.body);
    const updated = await this.projectService.transitionStage(
      authReq.user,
      String(req.params.id),
      payload.toStage,
      payload.note,
    );
    res.json({ data: updated });
  };

  listStageLogs = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const logs = await this.projectService.listStageLogs(authReq.user, String(req.params.id));
    res.json({ data: logs });
  };
}
