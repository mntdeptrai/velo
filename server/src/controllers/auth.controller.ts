import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { AuthService } from '../services/auth.service.js';

const loginSchema = z.object({
  email: z.string().trim().min(1),
  password: z.string().min(1),
});

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  login = async (req: Request, res: Response): Promise<void> => {
    const payload = loginSchema.parse(req.body);
    const result = await this.authService.login(payload.email, payload.password);
    res.json({ data: result });
  };

  me = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const user = await this.authService.getMe(authReq.user.id);
    res.json({ data: user });
  };
}
