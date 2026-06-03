import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { TaskHistoryService } from '../services/task-history.service.js';

export class TaskHistoryController extends BaseController {
  constructor(private readonly service = new TaskHistoryService()) {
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
        'Task history retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
