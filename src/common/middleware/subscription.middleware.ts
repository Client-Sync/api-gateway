import { Request, Response, NextFunction } from 'express';
import { AppDataSource } from '../../config/data-source.js';
import {
  Subscription,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../../modules/organization/entities/subscription.entity.js';
import { Plan, StoragePolicy } from '../../modules/organization/entities/plan.entity.js';
import { AppError } from '../exceptions/app-error.js';
import { Project } from '../../modules/project/entities/project.entity.js';
import { OrganizationMember } from '../../modules/organization/entities/organization-member.entity.js';
import { ProjectFile } from '../../modules/project/entities/project-file.entity.js';
import { UsageCacheService } from '../services/usage-cache.service.js';

export const PLAN_LIMITS = {
  [SubscriptionPlan.FREE]: {
    features: [] as string[],
  },
  [SubscriptionPlan.BASIC]: {
    features: ['private-projects', 'meetings'] as string[],
  },
  [SubscriptionPlan.PRO]: {
    features: ['private-projects', 'audit-logs', 'meetings', 'priority-support', 'custom-fields', 'automations'] as string[],
  },
  [SubscriptionPlan.ENTERPRISE]: {
    features: ['private-projects', 'audit-logs', 'meetings', 'priority-support', 'sso', 'custom-fields', 'automations'] as string[],
  },
};

export class SubscriptionMiddleware {
  static inject = async (req: Request, _res: Response, next: NextFunction) => {
    try {
      const organizationId = req.organizationId;
      if (!organizationId) {
        return next(new AppError('Organization context required', 400));
      }

      const subRepo = AppDataSource.getRepository(Subscription);
      let subscription = await subRepo.findOne({ where: { organizationId } });

      if (!subscription) {
        // Automatically create and save the default FREE subscription to DB
        subscription = await subRepo.save(
          subRepo.create({
            organizationId,
            plan: SubscriptionPlan.FREE,
            status: SubscriptionStatus.ACTIVE,
          })
        );
      }

      const planRepo = AppDataSource.getRepository(Plan);
      let planDetails = await planRepo.findOne({ where: { name: subscription.plan } });
      if (!planDetails) {
        planDetails = await planRepo.findOne({ where: { name: 'FREE' } });
      }

      const now = new Date();
      const periodEnd = subscription.currentPeriodEnd;
      let isFrozen = false;
      let isGracePeriod = false;

      // Frozen evaluation for expired subscriptions
      const isExpired =
        periodEnd &&
        now > periodEnd &&
        subscription.status !== SubscriptionStatus.ACTIVE &&
        subscription.status !== SubscriptionStatus.TRIALING;

      if (isExpired) {
        const gracePeriodDays = planDetails?.gracePeriodDays ?? 7;
        const gracePeriodEnd = new Date(
          periodEnd!.getTime() + gracePeriodDays * 24 * 60 * 60 * 1000,
        );
        if (now > gracePeriodEnd) {
          isFrozen = true;
        } else {
          isGracePeriod = true;
        }
      }

      if (
        subscription.status === SubscriptionStatus.CANCELED &&
        periodEnd &&
        now > periodEnd
      ) {
        isFrozen = true;
        isGracePeriod = false;
      }

      if (subscription.isResourceLocked) {
        isFrozen = true;
      }

      // Fix #6: Read storage usage from Redis cache instead of raw SUM() per request
      const totalBytes = await UsageCacheService.getStorageBytes(organizationId);

      const quotaMb = planDetails?.includedStorageMb ?? 1024;
      const quotaBytes = quotaMb * 1024 * 1024;
      const storagePolicy = subscription.storagePolicyOverride || planDetails?.storagePolicy || StoragePolicy.BLOCK;
      const isOverLimit = totalBytes > quotaBytes;

      req.subscription = {
        plan: subscription.plan,
        status: subscription.status,
        currentPeriodEnd: periodEnd,
        isFrozen,
        isGracePeriod,
        storage: {
          totalBytes,
          quotaBytes,
          policy: storagePolicy,
          isOverLimit,
        },
        limits: {
          maxActiveProjects: planDetails?.includedProjects ?? 3,
          maxArchivedProjects: planDetails?.maxArchivedProjects ?? 5,
          maxMembers: planDetails?.includedSeats ?? 5,
          features: planDetails?.features ?? [],
        },
      };

      next();
    } catch (err) {
      next(err);
    }
  };

  static preventFrozen = (req: Request, _res: Response, next: NextFunction) => {
    if (req.subscription?.isFrozen && req.method !== 'GET') {
      return next(
        new AppError(
          'Your workspace is currently frozen due to an expired subscription. Please upgrade to resume operations.',
          402,
        ),
      );
    }
    next();
  };

  static enforceStoragePolicy = (req: Request, _res: Response, next: NextFunction) => {
    if (req.method === 'GET') return next();

    const sub = req.subscription;
    if (sub && sub.storage && sub.storage.isOverLimit) {
      const policy = sub.storage.policy;
      if (policy === StoragePolicy.BLOCK) {
        return next(
          new AppError(
            'Your organization has exceeded its included storage limit. Uploads are blocked. Please upgrade or delete existing files.',
            402
          )
        );
      }
      if (policy === StoragePolicy.GRACE) {
        // Enforce hard block if grace status indicates it's expired
        const subRepo = AppDataSource.getRepository(Subscription);
        subRepo.findOne({ where: { organizationId: req.organizationId } }).then((s) => {
          if (s?.isGraceExpired) {
            return next(
              new AppError(
                'Your billing storage grace period has expired. Uploads are frozen. Please upgrade or update payment info.',
                402
              )
            );
          }
          next();
        }).catch(next);
        return;
      }
    }
    next();
  };


  static requireFeature = (feature: string) => {
    return (req: Request, _res: Response, next: NextFunction) => {
      const limits = req.subscription?.limits;
      if (!limits?.features.includes(feature) && !req.user?.isSuperAdmin) {
        return next(
          new AppError(
            `This feature (${feature}) is not available on your current plan.`,
            402,
          ),
        );
      }
      next();
    };
  };

  static checkProjectLimit = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      if (req.method !== 'POST') return next();

      const limit = req.subscription?.limits?.maxActiveProjects ?? 3;

      // Fix #6: Use cached project count
      const count = await UsageCacheService.getActiveProjectCount(req.organizationId!);

      if (count >= limit && !req.user?.isSuperAdmin) {
        return next(
          new AppError(
            `You've reached the limit of ${limit} active project${limit === 1 ? '' : 's'} on your current plan. Archive or delete a project, or upgrade your plan.`,
            402,
          ),
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };

  static checkArchiveLimit = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      const limit = req.subscription?.limits?.maxArchivedProjects ?? 5;

      if (limit >= 999999 || req.user?.isSuperAdmin) return next();

      const projectRepo = AppDataSource.getRepository(Project);
      const count = await projectRepo.count({
        where: { organizationId: req.organizationId, isArchived: true },
      });

      if (count >= limit) {
        return next(
          new AppError(
            `You've reached the limit of ${limit} archived project${limit === 1 ? '' : 's'} on your current plan. Delete an archived project or upgrade your plan to archive more.`,
            402,
          ),
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };

  static checkRestoreLimit = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      const limit = req.subscription?.limits?.maxActiveProjects ?? 3;

      if (limit >= 999999 || req.user?.isSuperAdmin) return next();

      const projectRepo = AppDataSource.getRepository(Project);
      const count = await projectRepo.count({
        where: { organizationId: req.organizationId, isArchived: false },
      });

      if (count >= limit) {
        return next(
          new AppError(
            `You can't restore this project — you already have ${count} active project${count === 1 ? '' : 's'} (limit: ${limit}). Archive or delete an active project first, or upgrade your plan.`,
            402,
          ),
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };

  static checkMemberLimit = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      if (req.method !== 'POST') return next();

      const limit = req.subscription?.limits?.maxMembers ?? 5;

      // Fix #6: Use cached member count
      const count = await UsageCacheService.getMemberCount(req.organizationId!);

      if (count >= limit && !req.user?.isSuperAdmin) {
        return next(
          new AppError(
            `You've reached the limit of ${limit} member${limit === 1 ? '' : 's'} on your current plan. Please upgrade your plan to invite more members.`,
            402,
          ),
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };
}
