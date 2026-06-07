import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { SubscriptionMiddleware } from '../../../common/middleware/subscription.middleware.js';
import { ValidateMiddleware } from '../../../common/middleware/validate.middleware.js';
import { InvitationController } from '../controllers/invitation.controller.js';
import { OrganizationController } from '../controllers/organization.controller.js';
import { RoleController } from '../controllers/role.controller.js';
import { OrganizationValidation } from '../validations/organization.validation.js';
import { UsageBillingController } from '../controllers/usage-billing.controller.js';
import { Container } from '../../../common/services/container.js';

const router = Router();
const controller = new OrganizationController();
const roleController = new RoleController();
const invitationController = new InvitationController();
const usageBillingController = Container.resolve(UsageBillingController);

router.get(
  '/:id/roles',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  roleController.list.bind(roleController),
);

router.post(
  '/:id/roles',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  roleController.create.bind(roleController),
);

router.patch(
  '/:id/roles/:roleId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  roleController.update.bind(roleController),
);

router.delete(
  '/:id/roles/:roleId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  roleController.delete.bind(roleController),
);

router.post(
  '/',
  AuthMiddleware.authenticate,
  ValidateMiddleware.validate(OrganizationValidation.create),
  controller.create.bind(controller),
);

router.get('/', AuthMiddleware.authenticate, controller.list.bind(controller));

router.get(
  '/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  controller.getById.bind(controller),
);

router.get(
  '/:id/subscription',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  (req, res) => res.json({ success: true, data: req.subscription }),
);

router.patch(
  '/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  ValidateMiddleware.validate(OrganizationValidation.update),
  controller.update.bind(controller),
);

router.post(
  '/:id/transfer-ownership',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  controller.transferOwnership.bind(controller),
);

router.delete(
  '/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:delete'),
  controller.delete.bind(controller),
);

router.get('/public/:slug', controller.getBySlug.bind(controller));
router.get(
  '/invitations/public/:token',
  invitationController.getByToken.bind(invitationController),
);

router.get(
  '/:id/me/membership',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  controller.getMyMembership.bind(controller),
);

router.get(
  '/:id/navigation',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  controller.getNavigation.bind(controller),
);

router.get(
  '/:id/members',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  controller.getMembers.bind(controller),
);

router.post(
  '/:id/members',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.checkMemberLimit,
  AuthMiddleware.authorize('members:create'),
  ValidateMiddleware.validate(OrganizationValidation.addMember),
  controller.addMember.bind(controller),
);

router.patch(
  '/:id/members/:memberId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:update'),
  ValidateMiddleware.validate(OrganizationValidation.updateMemberRole),
  controller.updateMemberRole.bind(controller),
);

router.delete(
  '/:id/members/:memberId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:delete'),
  controller.removeMember.bind(controller),
);

// Effective permissions for any member (admins only)
router.get(
  '/:id/members/:memberId/permissions',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.getMemberPermissions.bind(controller),
);

// Suspend/reactivate — preserves history, revokes access
router.patch(
  '/:id/members/:memberId/status',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:manage'),
  controller.updateMemberStatus.bind(controller),
);

router.get(
  '/:id/invitations',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  invitationController.list.bind(invitationController),
);

router.post(
  '/:id/invitations',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.checkMemberLimit,
  AuthMiddleware.authorize('members:create'),
  invitationController.invite.bind(invitationController),
);

router.delete(
  '/:id/invitations/:invitationId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:delete'),
  invitationController.revoke.bind(invitationController),
);

router.post(
  '/:id/invitations/:invitationId/resend',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:invite'),
  invitationController.resend.bind(invitationController),
);

router.post(
  '/invitations/accept',
  AuthMiddleware.authenticate,
  invitationController.accept.bind(invitationController),
);

// Security policy (MFA enforcement, IP allow-list, session timeout)
// SCIM token management (Enterprise only)
router.post(
  '/:id/scim/token',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  async (req, res, next) => {
    try {
      const crypto = await import('crypto');
      const { AppDataSource } = await import('../../../config/data-source.js');
      const { ScimToken } = await import('../entities/scim-token.entity.js');

      const rawToken = crypto.randomBytes(32).toString('hex');
      const tokenHash = crypto
        .createHash('sha256')
        .update(rawToken)
        .digest('hex');

      const repo = AppDataSource.getRepository(ScimToken);
      // Deactivate existing tokens
      await repo.update(
        { organizationId: req.params.id as string },
        { isActive: false },
      );

      const scimToken = repo.create({
        organizationId: req.params.id as string,
        tokenHash,
        isActive: true,
      });
      await repo.save(scimToken);

      // Return raw token only once — not stored, cannot be recovered
      return res.json({
        success: true,
        data: {
          token: rawToken,
          scimUrl: `${process.env.API_URL || 'https://your-api.com'}/scim/v2`,
          note: 'Store this token securely. It will not be shown again.',
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/:id/scim/token',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  async (req, res, next) => {
    try {
      const { AppDataSource } = await import('../../../config/data-source.js');
      const { ScimToken } = await import('../entities/scim-token.entity.js');
      await AppDataSource.getRepository(ScimToken).update(
        { organizationId: req.params.id as string },
        { isActive: false },
      );
      return res.json({
        success: true,
        data: null,
        message: 'SCIM token revoked',
      });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id/policy',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  controller.getPolicy.bind(controller),
);

router.patch(
  '/:id/policy',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  controller.updatePolicy.bind(controller),
);

// API Key management
router.get(
  '/:id/api-keys',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  async (req, res, next) => {
    try {
      const { AppDataSource } = await import('../../../config/data-source.js');
      const { ApiKey } = await import('../../auth/entities/api-key.entity.js');
      const keys = await AppDataSource.getRepository(ApiKey).find({
        where: { organizationId: req.params.id as string, isActive: true },
        order: { createdAt: 'DESC' },
      });
      return res.json({
        success: true,
        data: keys.map((k) => ({
          id: k.id,
          name: k.name,
          prefix: k.key.slice(0, 8),
          createdAt: k.createdAt,
          lastUsedAt: k.lastUsedAt ?? null,
        })),
      });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:id/api-keys',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  async (req, res, next) => {
    try {
      const { name } = req.body as { name?: string };
      if (!name || typeof name !== 'string' || !name.trim()) {
        return res
          .status(400)
          .json({ success: false, message: 'API key name is required' });
      }
      const crypto = await import('crypto');
      const { AppDataSource } = await import('../../../config/data-source.js');
      const { ApiKey } = await import('../../auth/entities/api-key.entity.js');
      const rawKey = `csk_${crypto.randomBytes(24).toString('hex')}`;
      const repo = AppDataSource.getRepository(ApiKey);
      const apiKey = repo.create({
        name: name.trim(),
        key: rawKey,
        organizationId: req.params.id as string,
        createdBy: req.user!.id,
        isActive: true,
      });
      await repo.save(apiKey);
      return res.status(201).json({
        success: true,
        data: {
          id: apiKey.id,
          name: apiKey.name,
          prefix: rawKey.slice(0, 8),
          fullKey: rawKey,
          createdAt: apiKey.createdAt,
          lastUsedAt: null,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/:id/api-keys/:keyId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  async (req, res, next) => {
    try {
      const { AppDataSource } = await import('../../../config/data-source.js');
      const { ApiKey } = await import('../../auth/entities/api-key.entity.js');
      const result = await AppDataSource.getRepository(ApiKey).update(
        {
          id: req.params.keyId as string,
          organizationId: req.params.id as string,
          isActive: true,
        },
        { isActive: false },
      );
      if (!result.affected) {
        return res
          .status(404)
          .json({ success: false, message: 'API key not found' });
      }
      return res.json({
        success: true,
        data: null,
        message: 'API key revoked',
      });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:id/usage/summary',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  usageBillingController.getSummary,
);

export default router;
