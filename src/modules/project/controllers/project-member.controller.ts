import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { ProjectMemberService } from '../services/project-member.service.js';
import { ProjectRole } from '../entities/project-member.entity.js';

export class ProjectMemberController extends BaseController {
  constructor(private readonly service = new ProjectMemberService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getMembers(
        req.params.projectId as string,
        (req.organizationId as string),
      );
      return this.sendResponse(
        res,
        result,
        'Project members retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  add = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { userId, role = ProjectRole.PROJECT_VIEWER } = req.body;
      if (!userId) return next(new Error('userId is required'));
      const result = await this.service.addMember(
        req.params.projectId as string,
        (req.organizationId as string),
        userId,
        role as ProjectRole,
      );
      return this.sendResponse(res, result, 'Member added to project', 201);
    } catch (err) {
      return next(err);
    }
  };

  remove = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.removeMember(
        req.params.projectId as string,
        (req.organizationId as string),
        req.params.userId as string,
      );
      return this.sendResponse(res, null, 'Member removed from project');
    } catch (err) {
      return next(err);
    }
  };

  leave = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.leaveProject(
        req.params.projectId as string,
        (req.organizationId as string),
        req.user!.id,
      );
      return this.sendResponse(res, null, 'Left project successfully');
    } catch (err) {
      return next(err);
    }
  };

  toggleStar = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.toggleStar(
        req.params.projectId as string,
        (req.organizationId as string),
        req.user!.id,
      );
      return this.sendResponse(
        res,
        result,
        'Project star toggled successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
