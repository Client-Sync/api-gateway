import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../common/base/base.controller.js';
import { AnalyticsService } from './analytics.service.js';

export class AnalyticsController extends BaseController {
  private readonly service: AnalyticsService;

  constructor(service?: AnalyticsService) {
    super();
    this.service = service ?? new AnalyticsService();
  }

  getMemberWorkload = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const orgId = req.params.orgId as string;
      const data = await this.service.getMemberWorkload(orgId);
      return this.sendResponse(
        res,
        data,
        'Member workload retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  getOrgAnalytics = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.orgId as string;
      const startDate = req.query.startDate as string | undefined;
      const endDate = req.query.endDate as string | undefined;
      const data = await this.service.getOrgAnalytics(
        orgId,
        startDate,
        endDate,
      );
      return this.sendResponse(
        res,
        data,
        'Organization analytics retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  getMemberProfile = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const orgId = req.params.orgId as string;
      const memberId = req.params.memberId as string;
      const data = await this.service.getMemberProfile(orgId, memberId);
      return this.sendResponse(
        res,
        data,
        'Member profile retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
