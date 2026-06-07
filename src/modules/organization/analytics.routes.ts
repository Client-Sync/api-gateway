import { Router } from 'express';
import { AuthMiddleware } from '../../common/middleware/auth.middleware.js';
import { AnalyticsController } from './analytics.controller.js';

const analyticsRouter = Router();
const controller = new AnalyticsController();

/**
 * All routes require:
 *   1. A valid JWT (authenticate)
 *   2. The org resolved from :orgId param (requireOrgFromParam)
 *   3. The 'organizations:read' permission
 *
 * Mount in app.ts as:
 *   app.use(`${API_PREFIX}/organizations`, analyticsRouter);
 *
 * Resulting paths:
 *   GET /api/v1/organizations/:orgId/analytics
 *   GET /api/v1/organizations/:orgId/analytics/workload
 *   GET /api/v1/organizations/:orgId/members/:memberId/profile
 */

// Org-wide analytics (supports ?startDate=&endDate=)
analyticsRouter.get(
  '/:orgId/analytics',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  controller.getOrgAnalytics,
);

// Member workload aggregation
analyticsRouter.get(
  '/:orgId/analytics/workload',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('organizations:read'),
  controller.getMemberWorkload,
);

// Member profile (also covers the workload detail for a specific member)
analyticsRouter.get(
  '/:orgId/members/:memberId/profile',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('members:read'),
  controller.getMemberProfile,
);

export { analyticsRouter };
export default analyticsRouter;
