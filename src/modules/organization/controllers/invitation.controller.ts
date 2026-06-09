import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { InvitationService } from '../services/invitation.service.js';

export class InvitationController extends BaseController {
  private invitationService = new InvitationService();

  invite = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { email, role } = req.body;
      const orgId = req.params.id as string;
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
      const invitations = await this.invitationService.list(
        req.params.id as string,
      );
      return this.sendResponse(res, invitations);
    } catch (err) {
      return next(err);
    }
  };

  revoke = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.invitationService.revoke(
        req.params.invitationId as string,
        (req as any).organizationId!,
      );
      return this.sendResponse(res, null, 'Invitation revoked successfully');
    } catch (err) {
      return next(err);
    }
  };

  resend = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.invitationService.resend(
        req.params.invitationId as string,
        (req as any).organizationId!,
      );
      return this.sendResponse(res, result, 'Invitation resent successfully');
    } catch (err) {
      return next(err);
    }
  };

  getByToken = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const invitation = await this.invitationService.getByToken(
        req.params.token as string,
      );
      return this.sendResponse(res, invitation);
    } catch (err) {
      return next(err);
    }
  };

  accept = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token } = req.body;
      const userId = (req as any).user.id;

      const member = await this.invitationService.accept(token, userId);
      return this.sendResponse(res, member, 'Invitation accepted successfully');
    } catch (err) {
      return next(err);
    }
  };
}
