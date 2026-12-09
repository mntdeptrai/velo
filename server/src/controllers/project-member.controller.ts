import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { ProjectService } from '../services/project.service.js';

const addMemberSchema = z.object({
  userId: z.string().uuid(),
  projectRole: z.enum(['lead', 'member']).default('member'),
});

const updateMemberRoleSchema = z.object({
  projectRole: z.enum(['lead', 'member']),
});

export class ProjectMemberController {
  constructor(private readonly projectService: ProjectService) {}

  add = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = addMemberSchema.parse(req.body);
    const updated = await this.projectService.addMember(
      authReq.user,
      String(req.params.id),
      payload.userId,
      payload.projectRole,
    );
    res.status(201).json({ data: updated });
  };

  updateRole = async (req: Request, res: Response): Promise<void> => {
    const payload = updateMemberRoleSchema.parse(req.body);
    const updated = await this.projectService.updateMemberRole(
      String(req.params.id),
      String(req.params.userId),
      payload.projectRole,
    );
    res.json({ data: updated });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const updated = await this.projectService.removeMember(
      String(req.params.id),
      String(req.params.userId),
    );
    res.json({ data: updated });
  };
}
