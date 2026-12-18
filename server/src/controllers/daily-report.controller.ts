import type { Request, Response } from 'express';
import { z } from 'zod';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { DailyReportService } from '../services/daily-report.service.js';

const dateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Ngày không hợp lệ (YYYY-MM-DD)');

const upsertDailyReportSchema = z.object({
  reportDate: dateStringSchema.optional(),
  completedWork: z.string().trim().min(1, 'Vui lòng nhập nội dung công việc đã làm').max(5000),
  nextPlan: z.string().max(3000).optional().default(''),
  blockers: z.string().max(3000).optional().default(''),
});

export class DailyReportController {
  constructor(private readonly dailyReportService: DailyReportService) {}

  draft = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const date =
      typeof req.query.date === 'string' && req.query.date.trim()
        ? dateStringSchema.parse(req.query.date.trim())
        : undefined;
    const data = await this.dailyReportService.getAutoDraft(authReq.user, date);
    res.json({ data });
  };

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
}
