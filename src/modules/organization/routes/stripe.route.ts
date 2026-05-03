import express, { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { StripeController } from '../controllers/stripe.controller.js';

const router = Router();
const controller = new StripeController();

router.post(
  '/:id/stripe/checkout',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  controller.createSession,
);

router.post(
  '/:id/stripe/portal',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  controller.createPortalSession,
);

router.get(
  '/:id/stripe/subscription',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  controller.getSubscription,
);

router.post('/webhook', controller.webhook);

export default router;
