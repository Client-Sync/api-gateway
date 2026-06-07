import { Router } from 'express';
import { AuthMiddleware } from '../../common/middleware/auth.middleware.js';
import { WebhookController } from './webhook.controller.js';

export const webhookRouter = Router({ mergeParams: true });

const controller = new WebhookController();

webhookRouter.post(
  '/:orgId/webhooks',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  controller.create,
);

webhookRouter.get(
  '/:orgId/webhooks',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  controller.list,
);

webhookRouter.get(
  '/:orgId/webhooks/:webhookId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  controller.getOne,
);

webhookRouter.patch(
  '/:orgId/webhooks/:webhookId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  controller.update,
);

webhookRouter.delete(
  '/:orgId/webhooks/:webhookId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  controller.delete,
);

webhookRouter.post(
  '/:orgId/webhooks/:webhookId/test',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  controller.test,
);
