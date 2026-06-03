import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { Logger } from '../../../common/logger/logger.js';
import { OrganizationService } from '../services/organization.service.js';

export class OrganizationController extends BaseController {
  private readonly service = new OrganizationService();
  private readonly logger = Logger;

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('POST /organizations');
      const result = await this.service.createOrganization(
        req.body,
        req.user!.id,
      );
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
      const result = await this.service.getOrganizationById(req.params.id as string);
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
      const result = await this.service.addMember(req.params.id as string, req.body);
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

  transferOwnership = async (req: Request, res: Response, next: NextFunction) => {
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

  getMyMembership = async (req: Request, res: Response, next: NextFunction) => {
    try {
      return this.sendResponse(res, req.membership, 'Membership fetched');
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
      const result = await this.service.getOrganizationBySlug(req.params.slug as string);
      return this.sendResponse(res, result, 'Organization fetched');
    } catch (err) {
      return next(err);
    }
  };
}
