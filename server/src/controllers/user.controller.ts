import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { UserService } from '../services/user.service.js';

const createUserSchema = z.object({
  fullName: z.string().trim().min(1).max(120),
  email: z.string().trim().min(1).max(120),
  password: z.string().min(6).max(128),
  systemRole: z.enum(['boss', 'staff']).default('staff'),
});

const updateUserSchema = z.object({
  fullName: z.string().trim().min(1).max(120).optional(),
  systemRole: z.enum(['boss', 'staff']).optional(),
  isActive: z.boolean().optional(),
});

const resetPasswordSchema = z.object({
  newPassword: z.string().min(6).max(128),
});

export class UserController {
  constructor(private readonly userService: UserService) {}

  list = async (_req: Request, res: Response): Promise<void> => {
    const users = await this.userService.listUsers();
    res.json({ data: users });
  };

  create = async (req: Request, res: Response): Promise<void> => {
    const payload = createUserSchema.parse(req.body);
    const created = await this.userService.createUser(payload);
    res.status(201).json({ data: created });
  };

  update = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = updateUserSchema.parse(req.body);
    const updated = await this.userService.updateUser(
      authReq.user.id,
      String(req.params.id),
      payload,
    );
    res.json({ data: updated });
  };

  resetPassword = async (req: Request, res: Response): Promise<void> => {
    const payload = resetPasswordSchema.parse(req.body);
    const updated = await this.userService.resetPassword(
      String(req.params.id),
      payload.newPassword,
    );
    res.json({ data: updated });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    await this.userService.deleteUser(authReq.user.id, String(req.params.id));
    res.status(204).send();
  };
}
