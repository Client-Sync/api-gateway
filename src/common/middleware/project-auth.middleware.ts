import { Request, Response, NextFunction } from 'express';
import { AppDataSource } from '../../config/data-source.js';
import {
  ProjectMember,
  ProjectRole,
} from '../../modules/project/entities/project-member.entity.js';
import { Project } from '../../modules/project/entities/project.entity.js';
import { AppError } from '../exceptions/app-error.js';

export class ProjectAuthMiddleware {
  static requireProjectRole = (allowedRoles: ProjectRole[]) => {
    return async (req: Request, _res: Response, next: NextFunction) => {
      try {
        if (req.user?.isSuperAdmin) return next();

        const projectId = (req.params.projectId || req.params.id) as string;
        const orgId = req.organizationId;
        const userId = req.user?.id;

        if (!projectId || !orgId || !userId) {
          throw new AppError(
            'Context missing for project-level authorization',
            400,
          );
        }

        // Allow GET reads on public projects without membership check
        if (req.method === 'GET') {
          const projectRepo = AppDataSource.getRepository(Project);
          const project = await projectRepo.findOne({
            where: { id: projectId, organizationId: orgId },
          });
          if (project && !project.isPrivate) {
            return next();
          }
        }

        const memberRepo = AppDataSource.getRepository(ProjectMember);
        const member = await memberRepo.findOne({
          where: { projectId, userId, organizationId: orgId },
        });

        if (!member) {
          throw new AppError('You are not a member of this project', 403);
        }

        if (!allowedRoles.includes(member.role)) {
          throw new AppError('Insufficient project-level permissions', 403);
        }

        // Attach member role context to the request
        req.projectMember = member;

        next();
      } catch (err) {
        next(err);
      }
    };
  };
}
