import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { ChecklistService } from '../services/checklist.service.js';

export class ChecklistController extends BaseController {
  constructor(private readonly service = new ChecklistService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByTask(
        req.params.taskId as string,
        (req.organizationId as string),
      );
      return this.sendResponse(
        res,
        result,
        'Checklist items retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.create(
        req.params.taskId as string,
        (req.organizationId as string),
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Checklist item created successfully',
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
        req.params.taskId as string,
        (req.organizationId as string),
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Checklist item updated successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.delete(
        req.params.id as string,
        req.params.taskId as string,
        (req.organizationId as string),
      );
      return this.sendResponse(
        res,
        result,
        'Checklist item deleted successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
