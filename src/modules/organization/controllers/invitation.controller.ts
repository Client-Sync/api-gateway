import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { InvitationService } from '../services/invitation.service.js';

export class InvitationController extends BaseController {
  private invitationService = new InvitationService();

  invite = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, role } = req.body;
      const orgId = req.params.id;
      const invitedBy = (req as any).user.id;

      const invitation = await this.invitationService.invite({
        email,
        organizationId: orgId,
        invitedBy,
        role,
      });

      return this.sendResponse(
        res,
        invitation,
        'Invitation sent successfully',
        201,
      );
    } catch (err) {
      return next(err);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const invitations = await this.invitationService.list(req.params.id);
      return this.sendResponse(res, invitations);
    } catch (err) {
      return next(err);
    }
  };

  revoke = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.invitationService.revoke(
        req.params.invitationId,
        req.params.id,
      );
      return this.sendResponse(res, null, 'Invitation revoked');
    } catch (err) {
      return next(err);
    }
  };

  getByToken = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const invitation = await this.invitationService.getByToken(
        req.params.token,
      );
      return this.sendResponse(res, invitation);
    } catch (err) {
      return next(err);
    }
  };
}
