import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { AnalyticsService } from '../services/analytics.service.js';

export class AnalyticsController extends BaseController {
  constructor(private readonly service = new AnalyticsService()) {
    super();
  }

  getStats = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const stats = await this.service.getDashboardStats(
        (req.organizationId as string),
        req.user?.id,
      );
      return this.sendResponse(res, stats, 'Analytics retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };
}
