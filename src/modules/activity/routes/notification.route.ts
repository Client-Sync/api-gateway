import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { NotificationController } from '../controllers/notification.controller.js';

const router = Router();
const controller = new NotificationController();

router.get('/me/all', AuthMiddleware.authenticate, controller.listAll);

router.get(
  '/:id/notifications',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  controller.list,
);

router.patch(
  '/notifications/:id/read',
  AuthMiddleware.authenticate,
  controller.markRead,
);

router.patch(
  '/:id/notifications/read-all',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  controller.markAllRead,
);

export default router;
