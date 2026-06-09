import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { UsageBillingService } from '../services/usage-billing.service.js';

export class UsageBillingController extends BaseController {
  constructor(private readonly service = new UsageBillingService()) {
    super();
  }

  getSummary = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const organizationId = req.params.id as string;
      const result = await this.service.getUsageSummary(organizationId);
      return this.sendResponse(
        res,
        result,
        'Usage summary retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
