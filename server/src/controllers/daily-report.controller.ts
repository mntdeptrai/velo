import path from 'node:path';
import type { Request, Response } from 'express';
import { z } from 'zod';
import { HttpError, type AuthenticatedRequest } from '../middleware/auth.js';
import { DailyReportService } from '../services/daily-report.service.js';

const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ (YYYY-MM-DD)');

const attachmentSchema = z.object({
  id: z.string().min(1).max(120),
  fileName: z.string().trim().min(1).max(260),
  fileType: z.enum(['image', 'file']),
  fileSize: z.number().int().min(0).max(50 * 1024 * 1024).default(0),
  url: z.string().trim().min(1).max(1000),
});

const upsertDailyReportSchema = z.object({
  reportDate: dateStringSchema.optional(),
  completedWork: z.string().trim().min(1, 'Vui lòng nhập nội dung công việc đã làm').max(5000),
  nextPlan: z.string().max(3000).optional().default(''),
  blockers: z.string().max(3000).optional().default(''),
  attachments: z.array(attachmentSchema).max(15).optional().default([]),
});

export class DailyReportController {
  constructor(private readonly dailyReportService: DailyReportService) {}

  list = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const date =
      typeof req.query.date === 'string' && req.query.date.trim()
        ? dateStringSchema.parse(req.query.date.trim())
        : undefined;
    const userId =
      typeof req.query.userId === 'string' && req.query.userId.trim()
        ? z.string().uuid().parse(req.query.userId.trim())
        : undefined;
    const data = await this.dailyReportService.listReports(authReq.user, { date, userId });
    res.json({ data });
  };

  upsert = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const payload = upsertDailyReportSchema.parse(req.body);
    const saved = await this.dailyReportService.upsertMyReport(authReq.user, payload);
    res.json({ data: saved });
  };

  uploadAttachment = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    if (!req.file) {
      throw new HttpError(400, 'Vui lòng chọn ảnh hoặc tệp đính kèm');
    }
    const attachment = await this.dailyReportService.uploadAttachment(authReq.user, req.file);
    res.status(201).json({ data: attachment });
  };

  getAttachment = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const { filePath, isSafeImage } = await this.dailyReportService.getAttachmentFile(
      authReq.user,
      String(req.params.filename),
    );
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      isSafeImage ? 'inline' : `attachment; filename="${path.basename(filePath)}"`,
    );
    res.sendFile(filePath);
  };
}
