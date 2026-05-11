import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { AdminController } from '../controllers/admin.controller.js';

const router = Router();
const controller = new AdminController();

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

export default router;
