import { NextFunction, Request, Response, Router } from 'express';
import { BaseController } from '../../common/base/base.controller.js';
import { AuthMiddleware } from '../../common/middleware/auth.middleware.js';
import { SubscriptionMiddleware } from '../../common/middleware/subscription.middleware.js';
import { BulkInviteService } from './bulk-invite.service.js';
import { InviteLinkService } from './invite-link.service.js';
import { OrgExportService } from './org-export.service.js';

const router = Router();

const inviteLinkService = new InviteLinkService();
const bulkInviteService = new BulkInviteService();
const orgExportService = new OrgExportService();

const baseCtrl = new (class extends BaseController {})();

router.post(
  '/:id/invite-link',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  AuthMiddleware.authorize('members:manage'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.id as string;
      const userId = (req as any).user.id;
      const { roleId, maxUsages = null } = req.body as {
        roleId: string;
        maxUsages?: number | null;
      };

      if (!roleId) {
        return res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'roleId is required',
          data: null,
        });
      }

      const link = await inviteLinkService.generateInviteLink(
        orgId,
        roleId,
        userId,
        maxUsages,
      );
      return baseCtrl['sendResponse'](res, link, 'Invite link generated', 201);
    } catch (err) {
      return next(err);
    }
  },
);

router.get(
  '/:id/invite-link',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const link = await inviteLinkService.getInviteLink(
        req.params.id as string,
      );
      return baseCtrl['sendResponse'](res, link);
    } catch (err) {
      return next(err);
    }
  },
);

router.delete(
  '/:id/invite-link',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      await inviteLinkService.revokeInviteLink(req.params.id as string);
      return baseCtrl['sendResponse'](res, null, 'Invite link revoked');
    } catch (err) {
      return next(err);
    }
  },
);

router.post(
  '/invite-link/accept',
  AuthMiddleware.authenticate,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { token } = req.body as { token: string };
      const userId = (req as any).user.id;

      if (!token) {
        return res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'token is required',
          data: null,
        });
      }

      const member = await inviteLinkService.acceptInviteLink(token, userId);
      return baseCtrl['sendResponse'](
        res,
        member,
        'Successfully joined the organization',
      );
    } catch (err) {
      return next(err);
    }
  },
);

router.post(
  '/:id/members/bulk-invite',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  AuthMiddleware.authorize('members:create'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.id as string;
      const userId = (req as any).user.id;
      const { csv } = req.body as { csv: string };

      if (!csv || typeof csv !== 'string') {
        return res.status(400).json({
          success: false,
          statusCode: 400,
          message: 'csv string is required',
          data: null,
        });
      }

      const rows = await bulkInviteService.parseCsvInvites(csv);
      const result = await bulkInviteService.bulkInvite(orgId, userId, rows);

      const statusCode = result.failed.length === 0 ? 200 : 207;
      return res.status(statusCode).json({
        success: true,
        statusCode,
        message:
          result.failed.length === 0
            ? 'All invitations sent successfully'
            : `${result.success.length} invitation(s) sent, ${result.failed.length} failed`,
        data: result,
      });
    } catch (err) {
      return next(err);
    }
  },
);

router.get(
  '/:id/export',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = req.params.id as string;
      const data = await orgExportService.exportOrgData(orgId);

      const filename = `org-export-${orgId}-${Date.now()}.json`;
      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${filename}"`,
      );

      return res.status(200).json(data);
    } catch (err) {
      return next(err);
    }
  },
);

export default router;
