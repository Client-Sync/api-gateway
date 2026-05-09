import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { ActivityService } from '../services/activity.service.js';

export class ActivityController extends BaseController {
  constructor(private readonly service = new ActivityService()) {
    super();
  }

  getLogs = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const logs = await this.service.getLogs(req.organizationId!);
      return this.sendResponse(
        res,
        logs,
        'Activity logs retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  getAuditLogs = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, action, resourceType } = req.query;
      const result = await this.service.getAuditLogs(req.organizationId!, {
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 50,
        action: action as string | undefined,
        resourceType: resourceType as string | undefined,
      });
      return this.sendResponse(
        res,
        result,
        'Audit logs retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
