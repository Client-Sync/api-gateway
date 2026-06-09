import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { DependencyService } from '../services/dependency.service.js';

export class DependencyController extends BaseController {
  constructor(private readonly service = new DependencyService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByTask(
        req.params.taskId as string,
        req.organizationId as string,
      );
      return this.sendResponse(
        res,
        result,
        'Dependencies retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.create({
        taskId: req.params.taskId as string,
        dependsOnTaskId: req.body.dependsOnTaskId,
        type: req.body.type,
        organizationId: req.organizationId as string,
      });
      return this.sendResponse(
        res,
        result,
        'Dependency created successfully',
        201,
      );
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
      return this.sendResponse(res, null, 'Dependency deleted successfully');
    } catch (err) {
      return next(err);
    }
  };
}
