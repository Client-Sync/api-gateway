import { Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { IsNull } from 'typeorm';
import { AppError } from '../exceptions/app-error.js';
import { Logger } from '../logger/logger.js';
import { env } from '../../config/env.js';
import { AppDataSource } from '../../config/data-source.js';
import { OrganizationMember } from '../../modules/organization/entities/organization-member.entity.js';
import { redis } from '../../config/redis.js';

interface JwtPayload {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
}

// Fix #15: Redis-backed membership cache (distributed across instances)
const CACHE_TTL_SECONDS = 10;
const CACHE_PREFIX = 'membership:';

async function getCachedMembership(userId: string, orgId: string): Promise<any | null> {
  try {
    const raw = await redis.get(`${CACHE_PREFIX}${userId}:${orgId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function setCachedMembership(userId: string, orgId: string, membership: any): Promise<void> {
  try {
    await redis.set(
      `${CACHE_PREFIX}${userId}:${orgId}`,
      JSON.stringify(membership),
      'EX',
      CACHE_TTL_SECONDS,
    );
  } catch {
    // Non-critical — continue without cache
  }
}

export class AuthMiddleware {
  static authenticate = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      const authHeader = req.headers.authorization;

      if (!authHeader?.startsWith('Bearer ')) {
        throw new AppError('Authentication required', 401);
      }

      const token = authHeader.split(' ')[1];

      const decoded = jwt.verify(token, env.jwt.accessSecret) as JwtPayload;

      req.user = {
        id: decoded.id,
        email: decoded.email,
        name: decoded.name,
        isSuperAdmin: decoded.isSuperAdmin,
      };

      next();
    } catch (err) {
      if (err instanceof jwt.TokenExpiredError) {
        return next(new AppError('Token expired', 401));
      }
      if (err instanceof jwt.JsonWebTokenError) {
        return next(new AppError('Invalid token', 401));
      }
      next(err);
    }
  };

  static requireOrg = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      const orgId = req.headers['x-organization-id'] as string | undefined;

      if (!orgId) {
        throw new AppError('X-Organization-Id header is required', 400);
      }

      req.organizationId = orgId;

      if (req.user?.isSuperAdmin) {
        return next();
      }

      if (req.method !== 'GET') {
        const { Subscription } = await import('../../modules/organization/entities/subscription.entity.js');
        const sub = await AppDataSource.getRepository(Subscription).findOne({
          where: { organizationId: orgId },
        });
        if (sub?.isResourceLocked) {
          throw new AppError(
            'Your workspace is locked due to outstanding payments or plan limits. Please update your subscription billing details.',
            402,
          );
        }
      }

      const cached = await getCachedMembership(req.user!.id, orgId);
      if (cached) {
        req.membership = cached;
        return next();
      }

      const memberRepo = AppDataSource.getRepository(OrganizationMember);

      const membership = await memberRepo.findOne({
        where: {
          userId: req.user!.id,
          organizationId: orgId,
          deletedAt: IsNull(),
        },
        relations: {
          roles: {
            role: {
              permissions: true
            }
          }
        } as any,
      });

      if (!membership) {
        throw new AppError('You are not a member of this organization', 403);
      }

      const roleNames = membership.roles.map((ur) => ur.role.name);
      const permissions = Array.from(
        new Set(
          membership.roles.flatMap((ur) =>
            ur.role.permissions.map((p) => p.permission),
          ),
        ),
      );

      req.membership = {
        id: membership.id,
        organizationId: membership.organizationId,
        userId: membership.userId,
        roles: roleNames,
        permissions: permissions,
      };

      await setCachedMembership(req.user!.id, orgId, req.membership);

      next();
    } catch (err) {
      next(err);
    }
  };

  static requireOrgFromParam = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      const orgId = (req.params.orgId || req.params.id) as string;

      if (!orgId) {
        throw new AppError('Organization ID is required', 400);
      }

      req.organizationId = orgId;

      if (req.user?.isSuperAdmin) {
        return next();
      }

      if (req.method !== 'GET') {
        const { Subscription } = await import('../../modules/organization/entities/subscription.entity.js');
        const sub = await AppDataSource.getRepository(Subscription).findOne({
          where: { organizationId: orgId },
        });
        if (sub?.isResourceLocked) {
          throw new AppError(
            'Your workspace is locked due to outstanding payments or plan limits. Please update your subscription billing details.',
            402,
          );
        }
      }

      const cached = await getCachedMembership(req.user!.id, orgId);
      if (cached) {
        req.membership = cached;
        return next();
      }

      const memberRepo = AppDataSource.getRepository(OrganizationMember);

      const membership = await memberRepo.findOne({
        where: {
          userId: req.user!.id,
          organizationId: orgId,
          deletedAt: IsNull(),
        },
        relations: {
          roles: {
            role: {
              permissions: true
            }
          }
        } as any,
      });

      if (!membership) {
        throw new AppError('You are not a member of this organization', 403);
      }

      const roleNames = membership.roles.map((ur) => ur.role.name);
      const permissions = Array.from(
        new Set(
          membership.roles.flatMap((ur) =>
            ur.role.permissions.map((p) => p.permission),
          ),
        ),
      );

      req.membership = {
        id: membership.id,
        organizationId: membership.organizationId,
        userId: membership.userId,
        roles: roleNames,
        permissions: permissions,
      };

      await setCachedMembership(req.user!.id, orgId, req.membership);

      next();
    } catch (err) {
      next(err);
    }
  };

  static authorize = (
    requiredPermission: string,
    options: { checkOwnership?: boolean } = {},
  ) => {
    return (req: Request, _res: Response, next: NextFunction) => {
      if (req.user?.isSuperAdmin) {
        return next();
      }

      if (!req.membership) {
        return next(new AppError('Organization context required', 403));
      }

      const { permissions } = req.membership;

      const hasPerm = import('../../config/permissions.js').then(
        ({ evaluatePermissions }) => {
          if (!evaluatePermissions(permissions, requiredPermission)) {
            Logger.warn(
              `Permission denied: user=${req.user?.id} required=${requiredPermission}`,
            );
            throw new AppError(
              `Insufficient permissions. Required: ${requiredPermission}`,
              403,
            );
          }
        },
      );

      hasPerm.then(() => next()).catch((err) => next(err));
    };
  };

  static superAdminOnly = (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    if (!req.user?.isSuperAdmin) {
      return next(new AppError('Super admin access required', 403));
    }
    next();
  };

  static requireRole = (roleName: string) => {
    return (req: Request, _res: Response, next: NextFunction) => {
      if (req.user?.isSuperAdmin) return next();

      if (!req.membership) {
        return next(new AppError('Organization context required', 403));
      }

      if (!req.membership.roles.includes(roleName)) {
        return next(new AppError(`Action requires ${roleName} role`, 403));
      }

      next();
    };
  };

  static requireProjectAccess = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      if (req.user?.isSuperAdmin) return next();

      if (!req.membership) {
        throw new AppError('Organization context required', 403);
      }

      if (
        req.membership.roles.includes('Owner') ||
        req.membership.roles.includes('Admin')
      ) {
        return next();
      }

      const projectId = (req.params.projectId || req.params.id) as string;
      if (!projectId) {
        return next();
      }

      const { Project } =
        await import('../../modules/project/entities/project.entity.js');
      const { ProjectMember } =
        await import('../../modules/project/entities/project-member.entity.js');

      const projectRepo = AppDataSource.getRepository(Project);
      const project = await projectRepo.findOne({
        where: { id: projectId, organizationId: req.organizationId },
      });

      if (!project) {
        throw new AppError('Project not found', 404);
      }

      if (!project.isPrivate) {
        return next();
      }

      const projectMemberRepo = AppDataSource.getRepository(ProjectMember);
      const isMember = await projectMemberRepo.findOne({
        where: {
          projectId,
          userId: req.user!.id,
          organizationId: req.organizationId,
        },
      });

      if (!isMember) {
        throw new AppError(
          'You do not have permission to access this private project',
          403,
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
