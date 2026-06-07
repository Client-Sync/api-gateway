import { NextFunction, Request, Response, Router } from 'express';
import { AuthMiddleware } from '../../common/middleware/auth.middleware.js';
import { BaseController } from '../../common/base/base.controller.js';
import { GuestMemberService } from './guest-member.service.js';

class GuestMemberController extends BaseController {
  private service = new GuestMemberService();

  /**
   * POST /organizations/:orgId/guests
   * Body: { email: string; projectIds: string[] }
   * Permission: members:create
   */
  invite = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.orgId as string;
      const invitedById = req.user!.id;
      const result = await this.service.inviteGuest(orgId, invitedById, {
        email: req.body.email,
        projectIds: req.body.projectIds,
      });
      return this.sendResponse(res, result, 'Guest invitation sent', 201);
    } catch (err) {
      return next(err);
    }
  };

  /**
   * GET /organizations/:orgId/guests
   * Permission: members:read
   */
  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getGuestMembers(
        req.params.orgId as string,
      );
      return this.sendResponse(res, result, 'Guest members fetched');
    } catch (err) {
      return next(err);
    }
  };

  /**
   * PATCH /organizations/:orgId/guests/:memberId/access
   * Body: { projectIds: string[] }
   * Permission: members:manage
   */
  updateAccess = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateGuestAccess(
        req.params.orgId as string,
        req.params.memberId as string,
        { projectIds: req.body.projectIds },
      );
      return this.sendResponse(res, result, 'Guest project access updated');
    } catch (err) {
      return next(err);
    }
  };

  /**
   * POST /organizations/:orgId/guests/:memberId/convert
   * Body: { roleId: string }
   * Permission: members:manage
   */
  convert = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.convertToFullMember(
        req.params.orgId as string,
        req.params.memberId as string,
        req.body.roleId,
      );
      return this.sendResponse(res, result, 'Guest converted to full member');
    } catch (err) {
      return next(err);
    }
  };
}

const controller = new GuestMemberController();

export const guestMemberRouter = Router({ mergeParams: true });

// POST /organizations/:orgId/guests — invite a guest
guestMemberRouter.post(
  '/',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:create'),
  controller.invite,
);

// GET /organizations/:orgId/guests — list all guests
guestMemberRouter.get(
  '/',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  controller.list,
);

// PATCH /organizations/:orgId/guests/:memberId/access — update guest project access
guestMemberRouter.patch(
  '/:memberId/access',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.updateAccess,
);

// POST /organizations/:orgId/guests/:memberId/convert — promote guest to full member
guestMemberRouter.post(
  '/:memberId/convert',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.convert,
);

export default guestMemberRouter;
