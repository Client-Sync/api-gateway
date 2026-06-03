import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { AdminController } from '../controllers/admin.controller.js';
import { AdminBillingController } from '../controllers/admin-billing.controller.js';

const router = Router();
const controller = new AdminController();
const billingController = new AdminBillingController();

router.get(
  '/stats',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  controller.getStats,
);

router.get(
  '/health',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  controller.getHealth,
);

router.get(
  '/organizations',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  controller.listOrganizations,
);

router.get(
  '/support',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  controller.listTickets,
);

router.patch(
  '/support/:id/resolve',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  controller.resolveTicket,
);

// ── Super Admin Billing & Pricing Console Endpoints ─────────────────────────
router.get(
  '/billing/plans',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  billingController.listPlans,
);

router.post(
  '/billing/plans',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  billingController.createOrUpdatePlan,
);

router.patch(
  '/organizations/:id/billing',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  billingController.overrideTenantBilling,
);

router.post(
  '/invoices/:id/refund',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  billingController.refundInvoice,
);

router.get(
  '/billing/analytics',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  billingController.getBillingAnalytics,
);

export default router;

