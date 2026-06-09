import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { ProjectTemplateService } from '../services/project-template.service.js';

export class ProjectTemplateController extends BaseController {
  constructor(private readonly service = new ProjectTemplateService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.list(req.organizationId as string);
      return this.sendResponse(res, result, 'Templates retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getById(
        req.params.id as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Template retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.create(
        req.organizationId as string,
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Template created successfully',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };

  createFromProject = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { projectId, name, description } = req.body;
      const result = await this.service.createFromProject(
        projectId,
        req.organizationId as string,
        name,
        description,
      );
      return this.sendResponse(
        res,
        result,
        'Template created from project successfully',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };

  deploy = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { templateId, name, projectKey, isPrivate, category } = req.body;
      const result = await this.service.deploy(
        req.organizationId as string,
        templateId,
        { name, projectKey, isPrivate, category },
        req.user!.id,
      );
      return this.sendResponse(
        res,
        result,
        'Template deployed into project successfully',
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
        req.organizationId as string,
      );
      return this.sendResponse(res, result, 'Template deleted successfully');
    } catch (err) {
      return next(err);
    }
  };
}
