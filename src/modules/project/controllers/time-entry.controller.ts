import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { TimeEntryService } from '../services/time-entry.service.js';

export class TimeEntryController extends BaseController {
  constructor(private readonly service = new TimeEntryService()) {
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
        'Time entries retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.create({
        ...req.body,
        taskId: req.params.taskId as string,
        userId: req.user!.id,
        organizationId: req.organizationId as string,
      });
      return this.sendResponse(
        res,
        result,
        'Time entry logged successfully',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };

  startTimer = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.startTimer(
        req.params.taskId as string,
        req.user!.id,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Timer started', 201);
    } catch (err) {
      return next(err);
    }
  };

  stopTimer = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.stopTimer(
        req.params.taskId as string,
        req.user!.id,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Timer stopped and time logged');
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
      return this.sendResponse(res, null, 'Time entry deleted successfully');
    } catch (err) {
      return next(err);
    }
  };

  getActiveTimer = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getActiveTimer(
        req.user!.id,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Active timer retrieved');
    } catch (err) {
      return next(err);
    }
  };
}
