import { NextFunction, Request, Response } from 'express';
import jwt from 'jsonwebtoken';
import { IsNull } from 'typeorm';
import { AppDataSource } from '../../config/data-source.js';
import { env } from '../../config/env.js';
import { redis } from '../../config/redis.js';
import { OrganizationMember } from '../../modules/organization/entities/organization-member.entity.js';
import { AppError } from '../exceptions/app-error.js';
import { Logger } from '../logger/logger.js';
import { getAccessTokenFromRequest } from '../utils/auth-cookies.js';
import { orgRateLimiter } from './org-rate-limiter.middleware.js';

interface JwtPayload {
  id: string;
  email: string;
  name: string;
  isSuperAdmin: boolean;
}

const CACHE_TTL_SECONDS = 10;
const CACHE_PREFIX = 'membership:';

interface CachedMembership {
  id: string;
  organizationId: string;
  userId: string;
  roles: string[];
  permissions: string[];
}

async function getCachedMembership(
  userId: string,
  orgId: string,
): Promise<CachedMembership | null> {
  try {
    const raw = await redis.get(`${CACHE_PREFIX}${userId}:${orgId}`);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function setCachedMembership(
  userId: string,
  orgId: string,
  membership: CachedMembership,
): Promise<void> {
  try {
    await redis.set(
      `${CACHE_PREFIX}${userId}:${orgId}`,
      JSON.stringify(membership),
      'EX',
      CACHE_TTL_SECONDS,
    );
  } catch {}
}

export class AuthMiddleware {
  static authenticate = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      const token = getAccessTokenFromRequest({
        cookies: (req as any).cookies,
        headers: req.headers as any,
      });

      if (!token) {
        throw new AppError('Authentication required', 401);
      }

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
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const orgId = req.headers['x-organization-id'] as string | undefined;

      if (!orgId) {
        throw new AppError('X-Organization-Id header is required', 400);
      }

      req.organizationId = orgId;

      if (req.user?.isSuperAdmin) {
        return orgRateLimiter(req, res, next);
      }

      if (req.method !== 'GET') {
        const { Subscription } =
          await import('../../modules/organization/entities/subscription.entity.js');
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
        return orgRateLimiter(req, res, next);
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
              permissions: true,
            },
          },
        } as any,
      });

      if (!membership) {
        throw new AppError('You are not a member of this organization', 403);
      }

      if (membership.status === 'SUSPENDED') {
        throw new AppError(
          'Your account has been suspended in this organization. Contact your admin.',
          403,
        );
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

      await orgRateLimiter(req, res, next);
    } catch (err) {
      next(err);
    }
  };

  static requireOrgFromParam = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const orgId = (req.params.orgId || req.params.id) as string;

      if (!orgId) {
        throw new AppError('Organization ID is required', 400);
      }

      req.organizationId = orgId;

      if (req.user?.isSuperAdmin) {
        return orgRateLimiter(req, res, next);
      }

      if (req.method !== 'GET') {
        const { Subscription } =
          await import('../../modules/organization/entities/subscription.entity.js');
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
        return orgRateLimiter(req, res, next);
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
              permissions: true,
            },
          },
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

      await orgRateLimiter(req, res, next);
    } catch (err) {
      next(err);
    }
  };

  static authorize = (
    requiredPermission: string,
    _options: { checkOwnership?: boolean } = {},
  ) => {
    return async (req: Request, _res: Response, next: NextFunction) => {
      try {
        if (req.user?.isSuperAdmin) return next();

        if (!req.membership) {
          return next(new AppError('Organization context required', 403));
        }

        let effectivePermissions = req.membership.permissions;

        const projectId =
          (req.params.projectId as string | undefined) ||
          (req.headers['x-project-id'] as string | undefined);

        if (projectId && req.membership.id) {
          try {
            const { ProjectPermissionService } =
              await import('../../modules/project/services/project-permission.service.js');
            effectivePermissions =
              await new ProjectPermissionService().resolveEffective(
                req.membership.id,
                projectId,
                effectivePermissions,
              );
          } catch {}
        }

        const { evaluatePermissions } =
          await import('../../config/permissions.js');

        if (!evaluatePermissions(effectivePermissions, requiredPermission)) {
          Logger.warn(
            `Permission denied: user=${req.user?.id} required=${requiredPermission} project=${projectId ?? 'none'}`,
          );
          return next(
            new AppError(
              `Insufficient permissions. Required: ${requiredPermission}`,
              403,
            ),
          );
        }

        next();
      } catch (err) {
        next(err);
      }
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
