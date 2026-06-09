import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { TaskService } from '../services/task.service.js';

export class TaskController extends BaseController {
  constructor(private readonly service = new TaskService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByProject(
        req.params.projectId as string,
        req.organizationId as string,
        req.query,
      );
      return this.sendResponse(res, result, 'Tasks retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getTaskById(
        req.params.id as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Task retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  listPublic = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listPublicByProject(
        req.params.projectId as string,
        req.params.slug as string,
      );
      return this.sendResponse(res, result, 'Tasks retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  approvePublic = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.approvePublicTask(
        req.params.id as string,
        req.params.projectId as string,
        req.params.slug as string,
        req.body.clientName,
      );
      return this.sendResponse(res, result, 'Task approved');
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.createTask({
        ...req.body,
        projectId: req.params.projectId as string,
        organizationId: req.organizationId as string,
        createdBy: req.user!.id,
      });
      return this.sendResponse(res, result, 'Task created successfully', 201);
    } catch (err) {
      return next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateTask(
        req.params.id as string,
        req.organizationId as string,
        req.body,
        req.user?.id,
      );
      return this.sendResponse(res, result, 'Task updated successfully');
    } catch (err) {
      return next(err);
    }
  };

  approve = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.approveTask(
        req.params.id as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(res, result, 'Task approved');
    } catch (err) {
      return next(err);
    }
  };

  reject = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.rejectTask(
        req.params.id as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(
        res,
        result,
        'Task rejected (changes requested)',
      );
    } catch (err) {
      return next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.deleteTask(
        req.params.id as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(res, null, 'Task deleted successfully');
    } catch (err) {
      return next(err);
    }
  };

  duplicate = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.duplicateTask(
        req.params.id as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(
        res,
        result,
        'Task duplicated successfully',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };

  getRecurrence = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getRecurrence(
        req.params.id as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Recurrence retrieved');
    } catch (err) {
      return next(err);
    }
  };

  setRecurrence = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.setRecurrence(
        req.params.id as string,
        req.organizationId as string,
        req.body,
      );
      return this.sendResponse(res, result, 'Recurrence set', 201);
    } catch (err) {
      return next(err);
    }
  };

  deleteRecurrence = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      await this.service.deleteRecurrence(
        req.params.id as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, null, 'Recurrence removed');
    } catch (err) {
      return next(err);
    }
  };

  bulkUpdate = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.bulkUpdate(
        req.organizationId as string,
        req.body,
      );
      return this.sendResponse(res, result, 'Tasks updated successfully');
    } catch (err) {
      return next(err);
    }
  };

  exportCsv = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { headers, rows } = await this.service.getTasksCsvData(
        req.params.projectId as string,
        req.organizationId as string,
      );

      const escapeCsvValue = (val: string): string => {
        if (!val) return '';
        const stringified = String(val);
        if (
          stringified.includes('"') ||
          stringified.includes(',') ||
          stringified.includes('\n') ||
          stringified.includes('\r')
        ) {
          return `"${stringified.replace(/"/g, '""')}"`;
        }
        return stringified;
      };

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="project-${req.params.projectId as string}-tasks.csv"`,
      );

      res.write(headers.map(escapeCsvValue).join(',') + '\n');

      for (const row of rows) {
        res.write(row.map(escapeCsvValue).join(',') + '\n');
      }

      res.end();
    } catch (err) {
      return next(err);
    }
  };
}
