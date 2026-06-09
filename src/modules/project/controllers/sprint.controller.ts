import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { SprintService } from '../services/sprint.service.js';

export class SprintController extends BaseController {
  constructor(private readonly service = new SprintService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByProject(
        req.params.projectId as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Sprints retrieved successfully');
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
      return this.sendResponse(res, result, 'Sprint created successfully', 201);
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
      return this.sendResponse(res, result, 'Sprint updated successfully');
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
      return this.sendResponse(res, null, 'Sprint deleted successfully');
    } catch (err) {
      return next(err);
    }
  };

  complete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.completeSprint(
        req.params.id as string,
        req.organizationId as string,
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Sprint completed and rolled over successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  getBurndown = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getBurndownData(
        req.params.id as string,
        req.organizationId as string,
      );
      return this.sendResponse(
        res,
        result,
        'Burndown data retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
