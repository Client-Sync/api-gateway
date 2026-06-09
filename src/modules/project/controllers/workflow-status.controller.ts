import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { WorkflowStatusService } from '../services/workflow-status.service.js';

export class WorkflowStatusController extends BaseController {
  constructor(private readonly service = new WorkflowStatusService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const projectId = req.params.projectId as string;
      const result = await this.service.listByProject(projectId);
      return this.sendResponse(
        res,
        result,
        'Workflow statuses retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const projectId = req.params.projectId as string;
      const organizationId = req.organizationId as string;
      const result = await this.service.create(
        projectId,
        organizationId,
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Workflow status created successfully',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id as string;
      const organizationId = req.organizationId as string;
      const result = await this.service.update(id, organizationId, req.body);
      return this.sendResponse(
        res,
        result,
        'Workflow status updated successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const id = req.params.id as string;
      const organizationId = req.organizationId as string;
      await this.service.delete(id, organizationId);
      return this.sendResponse(
        res,
        null,
        'Workflow status deleted successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  reorder = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const projectId = req.params.projectId as string;
      const { statusIds } = req.body;
      await this.service.reorder(projectId, statusIds);
      return this.sendResponse(
        res,
        null,
        'Workflow statuses reordered successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
