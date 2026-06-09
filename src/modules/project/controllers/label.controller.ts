import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { LabelService } from '../services/label.service.js';

export class LabelController extends BaseController {
  constructor(private readonly service = new LabelService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByProject(
        req.params.projectId as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Labels retrieved successfully');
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
      return this.sendResponse(res, result, 'Label created successfully', 201);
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
      return this.sendResponse(res, result, 'Label updated successfully');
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
      return this.sendResponse(res, null, 'Label deleted successfully');
    } catch (err) {
      return next(err);
    }
  };

  listByTask = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByTask(
        req.params.taskId as string,
        req.organizationId as string,
      );
      return this.sendResponse(
        res,
        result,
        'Task labels retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  addToTask = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.addToTask(
        req.params.taskId as string,
        req.body.labelId,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Label added to task', 201);
    } catch (err) {
      return next(err);
    }
  };

  removeFromTask = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.removeFromTask(
        req.params.taskId as string,
        req.params.labelId as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, null, 'Label removed from task');
    } catch (err) {
      return next(err);
    }
  };
}
