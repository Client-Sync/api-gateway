import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { NotificationController } from '../controllers/notification.controller.js';
import { PushSubscriptionController } from '../controllers/push-subscription.controller.js';

const router = Router();
const controller = new NotificationController();
const pushController = new PushSubscriptionController();

// ── Org-scoped notification routes ────────────────────────────────────────────
// Mounted at /api/v1/organizations — require org context

router.get(
  '/:id/notifications',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  controller.list,
);

router.patch(
  '/:id/notifications/read-all',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  controller.markAllRead,
);

export default router;

// ── User-scoped notification routes ───────────────────────────────────────────
// Mounted separately at /api/v1 — no org context needed

export const userNotificationRouter = Router();

userNotificationRouter.get(
  '/notifications/me',
  AuthMiddleware.authenticate,
  controller.listAll,
);

userNotificationRouter.patch(
  '/notifications/:id/read',
  AuthMiddleware.authenticate,
  controller.markRead,
);

userNotificationRouter.get(
  '/notifications/preferences',
  AuthMiddleware.authenticate,
  controller.getPreferences,
);

userNotificationRouter.patch(
  '/notifications/preferences/:type',
  AuthMiddleware.authenticate,
  controller.setPreference,
);

// ── Push subscription routes ──────────────────────────────────────────────────
// Also user-scoped — no org context needed

export const pushSubscriptionRouter = Router();

pushSubscriptionRouter.get(
  '/push-subscriptions/public-key',
  pushController.getPublicKey,
);
pushSubscriptionRouter.get(
  '/push-subscriptions',
  AuthMiddleware.authenticate,
  pushController.list,
);
pushSubscriptionRouter.post(
  '/push-subscriptions',
  AuthMiddleware.authenticate,
  pushController.subscribe,
);
pushSubscriptionRouter.delete(
  '/push-subscriptions',
  AuthMiddleware.authenticate,
  pushController.unsubscribe,
);
