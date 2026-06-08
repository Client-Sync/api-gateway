import { Router } from 'express';
import { AuthMiddleware } from '../../common/middleware/auth.middleware.js';
import { AnalyticsController } from './analytics.controller.js';

const analyticsRouter = Router();
const controller = new AnalyticsController();

analyticsRouter.get(
  '/:orgId/analytics',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  controller.getOrgAnalytics,
);

analyticsRouter.get(
  '/:orgId/analytics/workload',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  controller.getMemberWorkload,
);

analyticsRouter.get(
  '/:orgId/members/:memberId/profile',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  controller.getMemberProfile,
);

export { analyticsRouter };
export default analyticsRouter;
