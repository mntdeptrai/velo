import type { Request, Response } from 'express';
import { HttpError, type AuthenticatedRequest } from '../middleware/auth.js';
import { TaskAttachmentService } from '../services/task-attachment.service.js';

export class TaskAttachmentController {
  constructor(private readonly taskAttachmentService: TaskAttachmentService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const attachments = await this.taskAttachmentService.listTaskAttachments(
      authReq.user,
      String(req.params.id),
    );
    res.json({ data: attachments });
  };

  upload = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    if (!req.file) {
      throw new HttpError(400, 'Vui lòng chọn tệp báo cáo đính kèm');
    }
    const created = await this.taskAttachmentService.uploadTaskAttachment(
      authReq.user,
      String(req.params.id),
      req.file,
    );
    res.status(201).json({ data: created });
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    await this.taskAttachmentService.deleteTaskAttachment(
      authReq.user,
      String(req.params.id),
      String(req.params.attachmentId),
    );
    res.status(204).send();
  };
}
