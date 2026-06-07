import express, { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { StripeController } from '../controllers/stripe.controller.js';

const router = Router();
const controller = new StripeController();

// ─── Public (no auth) ───────────────────────────────────────────────────────
// Returns pricing config and plan limits — safe for a public pricing page
router.get('/plans', controller.getPlans);

// ─── Authenticated routes ────────────────────────────────────────────────────

router.post(
  '/:id/stripe/checkout',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('billing:manage'),
  controller.createSession,
);

router.post(
  '/:id/stripe/verify-session',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('billing:manage'),
  controller.verifySession,
);

router.post(
  '/:id/stripe/portal',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('billing:manage'),
  controller.createPortalSession,
);

router.post(
  '/:id/stripe/connect',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:update'),
  controller.createConnectAccount,
);

router.get(
  '/:id/stripe/subscription',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('billing:read'),
  controller.getSubscription,
);

router.get(
  '/:id/stripe/invoices',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('billing:read'),
  controller.getBillingHistory,
);

router.get(
  '/:id/stripe/upcoming-invoice',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('billing:read'),
  controller.getUpcomingInvoice,
);

// GET /organizations/:id/stripe/proration?plan=PRO&cadence=MONTHLY
router.get(
  '/:id/stripe/proration',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('billing:manage'),
  controller.previewProration,
);

router.delete(
  '/:id/stripe/subscription',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('billing:manage'),
  controller.cancelSubscription,
);

export default router;
