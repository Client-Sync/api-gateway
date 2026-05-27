import { Request, Response, NextFunction } from 'express';
import { AppDataSource } from '../../config/data-source.js';
import {
  Subscription,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../../modules/organization/entities/subscription.entity.js';
import { AppError } from '../exceptions/app-error.js';
import { Project } from '../../modules/project/entities/project.entity.js';
import { OrganizationMember } from '../../modules/organization/entities/organization-member.entity.js';

import { BILLING_CONFIG } from '../../config/billing.config.js';

export const PLAN_LIMITS = {
  [SubscriptionPlan.FREE]: {
    maxActiveProjects:
      BILLING_CONFIG.LIMITS[SubscriptionPlan.FREE].MAX_PROJECTS,
    maxArchivedProjects:
      BILLING_CONFIG.LIMITS[SubscriptionPlan.FREE].MAX_ARCHIVED_PROJECTS,
    maxMembers: BILLING_CONFIG.LIMITS[SubscriptionPlan.FREE].MAX_MEMBERS,
    features: BILLING_CONFIG.LIMITS[SubscriptionPlan.FREE].FEATURES,
  },
  [SubscriptionPlan.BASIC]: {
    maxActiveProjects:
      BILLING_CONFIG.LIMITS[SubscriptionPlan.BASIC].MAX_PROJECTS,
    maxArchivedProjects:
      BILLING_CONFIG.LIMITS[SubscriptionPlan.BASIC].MAX_ARCHIVED_PROJECTS,
    maxMembers: BILLING_CONFIG.LIMITS[SubscriptionPlan.BASIC].MAX_MEMBERS,
    features: BILLING_CONFIG.LIMITS[SubscriptionPlan.BASIC].FEATURES,
  },
  [SubscriptionPlan.PRO]: {
    maxActiveProjects: BILLING_CONFIG.LIMITS[SubscriptionPlan.PRO].MAX_PROJECTS,
    maxArchivedProjects:
      BILLING_CONFIG.LIMITS[SubscriptionPlan.PRO].MAX_ARCHIVED_PROJECTS,
    maxMembers: BILLING_CONFIG.LIMITS[SubscriptionPlan.PRO].MAX_MEMBERS,
    features: BILLING_CONFIG.LIMITS[SubscriptionPlan.PRO].FEATURES,
  },
  [SubscriptionPlan.ENTERPRISE]: {
    maxActiveProjects:
      BILLING_CONFIG.LIMITS[SubscriptionPlan.ENTERPRISE].MAX_PROJECTS,
    maxArchivedProjects:
      BILLING_CONFIG.LIMITS[SubscriptionPlan.ENTERPRISE].MAX_ARCHIVED_PROJECTS,
    maxMembers: BILLING_CONFIG.LIMITS[SubscriptionPlan.ENTERPRISE].MAX_MEMBERS,
    features: BILLING_CONFIG.LIMITS[SubscriptionPlan.ENTERPRISE].FEATURES,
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
        subscription = subRepo.create({
          organizationId,
          plan: SubscriptionPlan.FREE,
          status: SubscriptionStatus.ACTIVE,
        });
      }

      const now = new Date();
      const periodEnd = subscription.currentPeriodEnd;
      let isFrozen = false;
      let isGracePeriod = false;

      // Only compute grace/frozen if the subscription is expired AND not actively active
      const isExpired =
        periodEnd &&
        now > periodEnd &&
        subscription.status !== SubscriptionStatus.ACTIVE &&
        subscription.status !== SubscriptionStatus.TRIALING;

      if (isExpired) {
        const gracePeriodEnd = new Date(
          periodEnd!.getTime() + 7 * 24 * 60 * 60 * 1000,
        );
        if (now > gracePeriodEnd) {
          isFrozen = true;
        } else {
          isGracePeriod = true;
        }
      }

      // Also freeze immediately if status is CANCELED and period has ended
      if (
        subscription.status === SubscriptionStatus.CANCELED &&
        periodEnd &&
        now > periodEnd
      ) {
        isFrozen = true;
        isGracePeriod = false;
      }

      req.subscription = {
        plan: subscription.plan,
        status: subscription.status,
        currentPeriodEnd: periodEnd,
        isFrozen,
        isGracePeriod,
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

  static requireFeature = (feature: string) => {
    return (req: Request, _res: Response, next: NextFunction) => {
      const plan =
        (req.subscription?.plan as SubscriptionPlan) || SubscriptionPlan.FREE;
      const limits = PLAN_LIMITS[plan];
      if (!limits.features.includes(feature) && !req.user?.isSuperAdmin) {
        return next(
          new AppError(
            `This feature (${feature}) is not available on your current ${plan} plan.`,
            402,
          ),
        );
      }
      next();
    };
  };

  /**
   * Blocks project creation if the org has reached its active project limit.
   */
  static checkProjectLimit = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      if (req.method !== 'POST') return next();

      const plan =
        (req.subscription?.plan as SubscriptionPlan) || SubscriptionPlan.FREE;
      const limit = PLAN_LIMITS[plan].maxActiveProjects;

      const projectRepo = AppDataSource.getRepository(Project);
      const count = await projectRepo.count({
        where: { organizationId: req.organizationId, isArchived: false },
      });

      if (count >= limit && !req.user?.isSuperAdmin) {
        return next(
          new AppError(
            `You've reached the limit of ${limit} active project${limit === 1 ? '' : 's'} on the ${plan} plan. Archive or delete a project, or upgrade your plan.`,
            402,
          ),
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };

  /**
   * Blocks archiving a project if the org has reached its archived project limit.
   */
  static checkArchiveLimit = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      const plan =
        (req.subscription?.plan as SubscriptionPlan) || SubscriptionPlan.FREE;
      const limit = PLAN_LIMITS[plan].maxArchivedProjects;

      if (limit >= 999999 || req.user?.isSuperAdmin) return next();

      const projectRepo = AppDataSource.getRepository(Project);
      const count = await projectRepo.count({
        where: { organizationId: req.organizationId, isArchived: true },
      });

      if (count >= limit) {
        return next(
          new AppError(
            `You've reached the limit of ${limit} archived project${limit === 1 ? '' : 's'} on the ${plan} plan. Delete an archived project or upgrade your plan to archive more.`,
            402,
          ),
        );
      }

      next();
    } catch (err) {
      next(err);
    }
  };

  /**
   * Blocks restoring (unarchiving) a project if the org has reached its active project limit.
   */
  static checkRestoreLimit = async (
    req: Request,
    _res: Response,
    next: NextFunction,
  ) => {
    try {
      const plan =
        (req.subscription?.plan as SubscriptionPlan) || SubscriptionPlan.FREE;
      const limit = PLAN_LIMITS[plan].maxActiveProjects;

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

      const plan =
        (req.subscription?.plan as SubscriptionPlan) || SubscriptionPlan.FREE;
      const limit = PLAN_LIMITS[plan].maxMembers;

      const memberRepo = AppDataSource.getRepository(OrganizationMember);
      const count = await memberRepo.count({
        where: { organizationId: req.organizationId },
      });

      if (count >= limit && !req.user?.isSuperAdmin) {
        return next(
          new AppError(
            `You've reached the limit of ${limit} member${limit === 1 ? '' : 's'} on the ${plan} plan. Please upgrade your plan to invite more members.`,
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
