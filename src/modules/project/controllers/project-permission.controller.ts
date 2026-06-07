import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { ProjectPermissionService } from '../services/project-permission.service.js';

export class ProjectPermissionController extends BaseController {
  constructor(private readonly service = new ProjectPermissionService()) {
    super();
  }

  /** GET /organizations/:orgId/projects/:projectId/permissions */
  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByProject(
        req.params.projectId as string,
        req.organizationId as string,
      );
      return this.sendResponse(
        res,
        result,
        'Project permission overrides fetched',
      );
    } catch (err) {
      return next(err);
    }
  };

  /** PUT /organizations/:orgId/projects/:projectId/permissions/:memberId */
  upsert = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { grantedPermissions, deniedPermissions } = req.body;
      const result = await this.service.upsert(
        req.params.projectId as string,
        req.params.memberId as string,
        req.organizationId as string,
        { grantedPermissions, deniedPermissions },
      );
      return this.sendResponse(
        res,
        result,
        'Project permission overrides updated',
      );
    } catch (err) {
      return next(err);
    }
  };

  /** DELETE /organizations/:orgId/projects/:projectId/permissions/:memberId */
  remove = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.remove(
        req.params.projectId as string,
        req.params.memberId as string,
        req.organizationId as string,
      );
      return this.sendResponse(
        res,
        null,
        'Project permission overrides cleared',
      );
    } catch (err) {
      return next(err);
    }
  };
}
