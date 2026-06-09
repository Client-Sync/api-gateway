import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { GanttService } from '../services/gantt.service.js';

export class GanttController extends BaseController {
  constructor(private readonly service = new GanttService()) {
    super();
  }

  getGanttData = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const projectId = req.params.projectId as string;
      const organizationId = req.organizationId as string;
      const result = await this.service.getGanttData(projectId, organizationId);
      return this.sendResponse(
        res,
        result,
        'Gantt data retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  updateTaskDates = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const taskId = req.params.taskId as string;
      const organizationId = req.organizationId as string;
      const { startDate, dueDate } = req.body;
      await this.service.updateTaskDates(taskId, organizationId, {
        startDate,
        dueDate,
      });
      return this.sendResponse(res, null, 'Task dates updated successfully');
    } catch (err) {
      return next(err);
    }
  };

  getCriticalPath = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const projectId = req.params.projectId as string;
      const organizationId = req.organizationId as string;
      const result = await this.service.getCriticalPath(
        projectId,
        organizationId,
      );
      return this.sendResponse(
        res,
        result,
        'Critical path calculated successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
