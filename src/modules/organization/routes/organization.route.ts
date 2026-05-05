import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { ValidateMiddleware } from '../../../common/middleware/validate.middleware.js';
import { OrganizationController } from '../controllers/organization.controller.js';
import { RoleController } from '../controllers/role.controller.js';
import { InvitationController } from '../controllers/invitation.controller.js';
import { OrganizationValidation } from '../validations/organization.validation.js';

const router = Router();
const controller = new OrganizationController();
const roleController = new RoleController();
const invitationController = new InvitationController();

// Roles Management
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

// Organizations Lifecycle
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

router.patch(
  '/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  ValidateMiddleware.validate(OrganizationValidation.update),
  controller.update.bind(controller),
);

router.delete(
  '/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:delete'),
  controller.delete.bind(controller),
);

// Public Routes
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

// Member Management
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

// Invitations Management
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

// Global Invitation Routes (Not bound to a specific org ID in path)
router.post(
  '/invitations/accept',
  AuthMiddleware.authenticate,
  invitationController.accept.bind(invitationController),
);

export default router;
