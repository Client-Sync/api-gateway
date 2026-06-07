import { Router } from 'express';
import { ActivityController } from '../controllers/activity.controller.js';
import { AnalyticsController } from '../controllers/analytics.controller.js';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { SubscriptionMiddleware } from '../../../common/middleware/subscription.middleware.js';

const router = Router();
const controller = new ActivityController();
const analyticsController = new AnalyticsController();

router.get(
  '/:id/stats',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  analyticsController.getStats,
);

router.get(
  '/:id/activity',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  controller.getLogs,
);

router.get(
  '/:id/audit-logs',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('audit-logs'),
  AuthMiddleware.authorize('organizations:manage'),
  controller.getAuditLogs,
);

router.post(
  '/:id/audit-logs/verify',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('audit-logs'),
  AuthMiddleware.authorize('organizations:manage'),
  controller.verifyIntegrity,
);

// GET /organizations/:id/audit-logs/export?format=csv&startDate=&endDate=&action=&resourceType=
router.get(
  '/:id/audit-logs/export',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('audit-logs'),
  AuthMiddleware.authorize('organizations:manage'),
  controller.exportAuditLogs,
);

export default router;
