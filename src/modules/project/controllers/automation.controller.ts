import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { AutomationService } from '../services/automation.service.js';

export class AutomationController extends BaseController {
  constructor(private readonly service = new AutomationService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByProject(
        req.params.projectId as string,
        req.organizationId as string,
      );
      return this.sendResponse(
        res,
        result,
        'Automations retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.create({
        ...req.body,
        projectId: req.params.projectId as string,
        organizationId: req.organizationId as string,
      });
      return this.sendResponse(
        res,
        result,
        'Automation created successfully',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.update(
        req.params.id as string,
        req.organizationId as string,
        req.body,
      );
      return this.sendResponse(res, result, 'Automation updated successfully');
    } catch (err) {
      return next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.delete(
        req.params.id as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, null, 'Automation deleted successfully');
    } catch (err) {
      return next(err);
    }
  };
}
