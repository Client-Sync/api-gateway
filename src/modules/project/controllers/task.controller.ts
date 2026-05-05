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
        req.params.projectId,
        req.organizationId!,
      );
      return this.sendResponse(res, result, 'Tasks retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  listPublic = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listPublicByProject(
        req.params.projectId,
        req.params.slug,
      );
      return this.sendResponse(res, result, 'Tasks retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  approvePublic = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.approvePublicTask(
        req.params.id,
        req.params.projectId,
        req.params.slug,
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
        projectId: req.params.projectId,
        organizationId: req.organizationId!,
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
        req.params.id,
        req.organizationId!,
        req.body,
      );
      return this.sendResponse(res, result, 'Task updated successfully');
    } catch (err) {
      return next(err);
    }
  };

  approve = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.approveTask(
        req.params.id,
        req.organizationId!,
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
        req.params.id,
        req.organizationId!,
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
        req.params.id,
        req.organizationId!,
        req.user!.id,
      );
      return this.sendResponse(res, null, 'Task deleted successfully');
    } catch (err) {
      return next(err);
    }
  };
}
