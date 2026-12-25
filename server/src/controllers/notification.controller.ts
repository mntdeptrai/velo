import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { NotificationService } from '../services/notification.service.js';

export class NotificationController {
  constructor(private readonly notificationService: NotificationService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const items = await this.notificationService.listForUser(authReq.user.id);
    res.json({ data: items });
  };

  markRead = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    await this.notificationService.markRead(authReq.user.id, String(req.params.id));
    res.status(204).send();
  };

  markAllRead = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    await this.notificationService.markAllRead(authReq.user.id);
    res.status(204).send();
  };

  delete = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    await this.notificationService.delete(authReq.user.id, String(req.params.id));
    res.status(204).send();
  };

  deleteAll = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    await this.notificationService.deleteAll(authReq.user.id);
    res.status(204).send();
  };
}
