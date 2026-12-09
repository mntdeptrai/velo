import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../middleware/auth.js';
import { AnalyticsService } from '../services/analytics.service.js';

export class AnalyticsController {
  constructor(private readonly analyticsService: AnalyticsService) {}

  overview = async (req: Request, res: Response): Promise<void> => {
    const authReq = req as AuthenticatedRequest;
    const overview = await this.analyticsService.getOverview(authReq.user);
    res.json({ data: overview });
  };
}
