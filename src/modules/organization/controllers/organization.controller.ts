import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { Logger } from '../../../common/logger/logger.js';
import { OrganizationService } from '../services/organization.service.js';
import {
  getCountryCode,
  getDefaultTimezone,
  getDefaultCurrency,
} from '../../../common/utils/geo.utils.js';

export class OrganizationController extends BaseController {
  private readonly service = new OrganizationService();
  private readonly logger = Logger;

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('POST /organizations');
      const countryCode = await getCountryCode(req);
      const data = {
        ...req.body,
        timezone: req.body.timezone ?? getDefaultTimezone(countryCode),
        currency: req.body.currency ?? getDefaultCurrency(countryCode),
      };
      const result = await this.service.createOrganization(data, req.user!.id);
      return this.sendResponse(res, result, 'Organization created', 201);
    } catch (err) {
      return next(err);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getUserOrganizations(req.user!.id);
      return this.sendResponse(res, result, 'Organizations fetched');
    } catch (err) {
      return next(err);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getOrganizationById(
        req.params.id as string,
      );
      return this.sendResponse(res, result, 'Organization fetched');
    } catch (err) {
      return next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateOrganization(
        req.params.id as string,
        req.body,
      );
      return this.sendResponse(res, result, 'Organization updated');
    } catch (err) {
      return next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.deleteOrganization(req.params.id as string);
      return this.sendResponse(res, null, 'Organization deleted');
    } catch (err) {
      return next(err);
    }
  };

  getMembers = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getMembers(req.params.id as string);
      return this.sendResponse(res, result, 'Members fetched');
    } catch (err) {
      return next(err);
    }
  };

  addMember = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.addMember(
        req.params.id as string,
        req.body,
      );
      return this.sendResponse(res, result, 'Member added', 201);
    } catch (err) {
      return next(err);
    }
  };

  updateMemberRole = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const result = await this.service.updateMemberRole(
        req.params.memberId as string,
        req.body.roleId,
        req.membership,
      );
      return this.sendResponse(res, result, 'Member role updated');
    } catch (err) {
      return next(err);
    }
  };

  transferOwnership = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      await this.service.transferOwnership(
        req.params.id as string,
        req.body.targetMemberId,
        req.user!.id,
      );
      return this.sendResponse(res, null, 'Ownership transferred successfully');
    } catch (err) {
      return next(err);
    }
  };

  removeMember = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.removeMember(req.params.memberId as string);
      return this.sendResponse(res, null, 'Member removed');
    } catch (err) {
      return next(err);
    }
  };

  updateMemberStatus = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { status } = req.body; // 'ACTIVE' | 'SUSPENDED'
      const result = await this.service.updateMemberStatus(
        req.params.id as string,
        req.params.memberId as string,
        status,
        req.user!.id,
      );
      return this.sendResponse(
        res,
        result,
        `Member ${status.toLowerCase()} successfully`,
      );
    } catch (err) {
      return next(err);
    }
  };

  getMyMembership = async (req: Request, res: Response, next: NextFunction) => {
    try {
      return this.sendResponse(res, req.membership, 'Membership fetched');
    } catch (err) {
      next(err);
    }
  };

  /** GET /organizations/:id/members/:memberId/permissions
   *  Returns the computed effective permission set for any member.
   *  Admins only — used for "what can this user do?" auditing. */
  getPolicy = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { AppDataSource } = await import('../../../config/data-source.js');
      const { OrganizationPolicy } =
        await import('../entities/organization-policy.entity.js');
      const policy = await AppDataSource.getRepository(
        OrganizationPolicy,
      ).findOne({
        where: { organizationId: req.params.id as string },
      });
      return this.sendResponse(
        res,
        policy ?? {
          requireMfa: false,
          minPasswordLength: 8,
          sessionTimeoutMinutes: 0,
          allowedIpRanges: [],
        },
        'Policy fetched',
      );
    } catch (err) {
      next(err);
    }
  };

  updatePolicy = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { AppDataSource } = await import('../../../config/data-source.js');
      const { OrganizationPolicy } =
        await import('../entities/organization-policy.entity.js');
      const repo = AppDataSource.getRepository(OrganizationPolicy);
      let policy = await repo.findOne({
        where: { organizationId: req.params.id as string },
      });
      if (!policy) {
        policy = repo.create({ organizationId: req.params.id as string });
      }
      const {
        requireMfa,
        minPasswordLength,
        sessionTimeoutMinutes,
        allowedIpRanges,
      } = req.body;
      if (requireMfa !== undefined) policy.requireMfa = requireMfa;
      if (minPasswordLength !== undefined)
        policy.minPasswordLength = minPasswordLength;
      if (sessionTimeoutMinutes !== undefined)
        policy.sessionTimeoutMinutes = sessionTimeoutMinutes;
      if (allowedIpRanges !== undefined)
        policy.allowedIpRanges = allowedIpRanges;
      await repo.save(policy);
      return this.sendResponse(res, policy, 'Policy updated');
    } catch (err) {
      next(err);
    }
  };

  getMemberPermissions = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const { memberId } = req.params;
      const { AppDataSource } = await import('../../../config/data-source.js');
      const { OrganizationMember } =
        await import('../entities/organization-member.entity.js');

      const membership = await AppDataSource.getRepository(
        OrganizationMember,
      ).findOne({
        where: {
          id: memberId as string,
          organizationId: req.params.id as string,
        },
        relations: { roles: { role: { permissions: true } } } as any,
      });

      if (!membership) {
        return next(new Error('Member not found'));
      }

      const roles = membership.roles?.map((ur: any) => ur.role.name) ?? [];
      const permissions = Array.from(
        new Set(
          membership.roles?.flatMap(
            (ur: any) =>
              ur.role.permissions?.map((p: any) => p.permission) ?? [],
          ) ?? [],
        ),
      );

      return this.sendResponse(
        res,
        { memberId, roles, permissions },
        'Effective permissions fetched',
      );
    } catch (err) {
      next(err);
    }
  };

  getNavigation = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { NavigationService } =
        await import('../services/navigation.service.js');
      const { PLAN_LIMITS } =
        await import('../../../common/middleware/subscription.middleware.js');
      const { StripeService } = await import('../services/stripe.service.js');

      const stripeService = new StripeService();
      const sub = await stripeService.getSubscription(req.params.id as string);
      const planFeatures = sub ? PLAN_LIMITS[sub.plan].features : [];

      const nav = NavigationService.getFilteredNavigation(
        req.membership!.permissions,
        req.membership!.roles,
        planFeatures,
      );

      return this.sendResponse(res, nav, 'Navigation fetched');
    } catch (err) {
      return next(err);
    }
  };

  getBySlug = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getOrganizationBySlug(
        req.params.slug as string,
      );
      return this.sendResponse(res, result, 'Organization fetched');
    } catch (err) {
      return next(err);
    }
  };
}
