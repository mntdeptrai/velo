import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { ChatService } from '../services/chat.service.js';

const reactionSchema = z.object({
  emoji: z.string().trim().min(1).max(16),
});

const convertToTaskSchema = z.object({
  stage: z.enum([
    'survey',
    'quotation',
    'implementation',
    'testing',
    'review',
    'completed',
  ]),
  title: z.string().trim().min(1).max(300),
  priority: z.enum(['low', 'medium', 'high', 'urgent']).default('medium'),
  estimateHours: z.number().min(0).max(10000).default(0),
  deadline: z.string().datetime().nullable().optional(),
  ownerId: z.string().uuid(),
});

export class MessageController {
  constructor(private readonly chatService: ChatService) {}

  toggleReaction = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = reactionSchema.parse(req.body);
    const updated = await this.chatService.toggleReaction(
      authReq.user,
      String(req.params.id),
      payload.emoji,
    );
    res.json({ data: updated });
  };

  togglePin = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const updated = await this.chatService.togglePin(authReq.user, String(req.params.id));
    res.json({ data: updated });
  };

  recall = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const updated = await this.chatService.recallMessage(authReq.user, String(req.params.id));
    res.json({ data: updated });
  };

  convertToTask = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = convertToTaskSchema.parse(req.body);
    const result = await this.chatService.convertMessageToTask(
      authReq.user,
      String(req.params.id),
      payload,
    );
    res.status(201).json({ data: result });
  };
}
