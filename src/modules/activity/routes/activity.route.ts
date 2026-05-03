import { Router } from 'express';
import { ActivityController } from '../controllers/activity.controller.js';
import { AnalyticsController } from '../controllers/analytics.controller.js';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';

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

export default router;
