import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { SavedViewService } from '../services/saved-view.service.js';

export class SavedViewController extends BaseController {
  constructor(private readonly service = new SavedViewService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByProject(
        req.params.projectId as string,
        req.user!.id,
        (req.organizationId as string),
      );
      return this.sendResponse(
        res,
        result,
        'Saved views retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.create(
        req.params.projectId as string,
        req.user!.id,
        (req.organizationId as string),
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Saved view created successfully',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.delete(
        req.params.id as string,
        req.params.projectId as string,
        req.user!.id,
        (req.organizationId as string),
      );
      return this.sendResponse(res, result, 'Saved view deleted successfully');
    } catch (err) {
      return next(err);
    }
  };
}
