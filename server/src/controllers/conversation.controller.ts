import path from 'node:path';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { HttpError, type AuthenticatedRequest } from '../middleware/auth.js';
import { ChatService } from '../services/chat.service.js';

const openDirectSchema = z.object({
  targetUserId: z.string().uuid(),
});

const sendMessageSchema = z.object({
  content: z.string().trim().min(1).max(8000),
  replyToId: z.string().uuid().nullable().optional(),
});

const markReadSchema = z.object({
  lastReadMessageId: z.string().uuid(),
});

export class ConversationController {
  constructor(private readonly chatService: ChatService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const conversations = await this.chatService.listConversations(authReq.user);
    res.json({ data: conversations });
  };

  openDirect = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = openDirectSchema.parse(req.body);
    const conversation = await this.chatService.openDirectConversation(
      authReq.user,
      payload.targetUserId,
    );
    res.json({ data: conversation });
  };

  listMessages = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const cursor = typeof req.query.cursor === 'string' ? req.query.cursor : undefined;
    const result = await this.chatService.listMessages(authReq.user, String(req.params.id), cursor);
    res.json({ data: result });
  };

  sendMessage = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = sendMessageSchema.parse(req.body);
    const created = await this.chatService.sendMessage(authReq.user, String(req.params.id), {
      content: payload.content,
      replyToId: payload.replyToId,
    });
    res.status(201).json({ data: created });
  };

  uploadAttachment = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    if (!req.file) {
      throw new HttpError(400, 'Vui lòng chọn tệp đính kèm');
    }
    const caption = typeof req.body?.content === 'string' ? req.body.content : undefined;
    const created = await this.chatService.uploadAttachment(
      authReq.user,
      String(req.params.id),
      req.file,
      caption,
    );
    res.status(201).json({ data: created });
  };

  getAttachment = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const { filePath, isSafeImage } = await this.chatService.getAttachmentFile(
      authReq.user,
      String(req.params.id),
      String(req.params.filename),
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      isSafeImage ? 'inline' : `attachment; filename="${path.basename(filePath)}"`,
    );
    res.sendFile(filePath);
  };

  markRead = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = markReadSchema.parse(req.body);
    await this.chatService.markRead(
      authReq.user,
      String(req.params.id),
      payload.lastReadMessageId,
    );
    res.status(204).send();
  };
}
