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
}
