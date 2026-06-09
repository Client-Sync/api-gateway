import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { ProjectService } from '../services/project.service.js';

export class ProjectController extends BaseController {
  constructor(private readonly service = new ProjectService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { evaluatePermissions } =
        await import('../../../config/permissions.js');
      const hasGlobalAccess =
        evaluatePermissions(
          req.membership?.permissions || [],
          'projects:manage',
        ) ||
        evaluatePermissions(req.membership?.permissions || [], 'projects:*');

      const includeArchived = req.query.includeArchived === 'true';
      const result = await this.service.getProjects(
        req.organizationId as string,
        req.user!.id,
        hasGlobalAccess,
        includeArchived,
      );
      return this.sendResponse(res, result, 'Projects retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { evaluatePermissions } =
        await import('../../../config/permissions.js');
      const hasGlobalAccess =
        evaluatePermissions(
          req.membership?.permissions || [],
          'projects:manage',
        ) ||
        evaluatePermissions(req.membership?.permissions || [], 'projects:*');

      const result = await this.service.getProjectById(
        req.params.id as string,
        req.organizationId as string,
        req.user!.id,
        hasGlobalAccess,
      );
      return this.sendResponse(res, result, 'Project retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.createProject({
        ...req.body,
        organizationId: req.organizationId as string,
        createdBy: req.user!.id,
      });
      return this.sendResponse(
        res,
        result,
        'Project created successfully',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateProject(
        req.params.id as string,
        req.organizationId as string,
        req.body,
      );
      return this.sendResponse(res, result, 'Project updated successfully');
    } catch (err) {
      return next(err);
    }
  };
  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.deleteProject(
        req.params.id as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, null, 'Project deleted successfully');
    } catch (err) {
      return next(err);
    }
  };
  archive = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.archiveProject(
        req.params.id as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(res, result, 'Project archived successfully');
    } catch (err) {
      return next(err);
    }
  };

  unarchive = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.unarchiveProject(
        req.params.id as string,
        req.organizationId as string,
        req.user!.id,
      );
      return this.sendResponse(res, result, 'Project restored successfully');
    } catch (err) {
      return next(err);
    }
  };

  listPublic = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getPublicProjects(
        req.params.slug as string,
      );
      return this.sendResponse(
        res,
        result,
        'Public projects retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  getPublicById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getPublicProjectById(
        req.params.slug as string,
        req.params.id as string,
      );
      return this.sendResponse(
        res,
        result,
        'Public project retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
