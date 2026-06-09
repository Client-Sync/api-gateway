import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { DashboardWidgetService } from '../services/dashboard-widget.service.js';

export class DashboardWidgetController extends BaseController {
  constructor(private readonly service = new DashboardWidgetService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const organizationId = req.organizationId as string;
      const result = await this.service.listByUserAndOrg(
        userId,
        organizationId,
      );
      return this.sendResponse(
        res,
        result,
        'Dashboard widgets retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const organizationId = req.organizationId as string;
      const result = await this.service.create(
        userId,
        organizationId,
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Dashboard widget created successfully',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id as string;
      const userId = req.user!.id;
      const organizationId = req.organizationId as string;
      const result = await this.service.update(
        id,
        userId,
        organizationId,
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Dashboard widget updated successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id as string;
      const userId = req.user!.id;
      const organizationId = req.organizationId as string;
      await this.service.delete(id, userId, organizationId);
      return this.sendResponse(
        res,
        null,
        'Dashboard widget deleted successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  updateLayout = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const organizationId = req.organizationId as string;
      const { layouts } = req.body;
      await this.service.updateLayout(userId, organizationId, layouts);
      return this.sendResponse(
        res,
        null,
        'Dashboard widgets layout updated successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
