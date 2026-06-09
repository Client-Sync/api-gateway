import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { CustomFieldService } from '../services/custom-field.service.js';

export class CustomFieldController extends BaseController {
  constructor(private readonly service = new CustomFieldService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByProject(
        req.params.projectId as string,
        req.organizationId as string,
      );
      return this.sendResponse(
        res,
        result,
        'Custom fields retrieved successfully',
      );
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
      return this.sendResponse(
        res,
        result,
        'Custom field created successfully',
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
        req.organizationId as string,
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Custom field updated successfully',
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
      return this.sendResponse(res, null, 'Custom field deleted successfully');
    } catch (err) {
      return next(err);
    }
  };

  listValues = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getValuesForTask(
        req.params.taskId as string,
        req.organizationId as string,
      );
      return this.sendResponse(
        res,
        result,
        'Task custom values retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  updateValues = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateValues(
        req.params.taskId as string,
        req.organizationId as string,
        req.body.values,
      );
      return this.sendResponse(
        res,
        result,
        'Task custom values updated successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
