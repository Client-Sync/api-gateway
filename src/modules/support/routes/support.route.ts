import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { upload } from '../../../common/middleware/upload.middleware.js';
import { SupportController } from '../controllers/support.controller.js';

const router = Router();
const controller = new SupportController();

router.post(
  '/upload',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrg,
  AuthMiddleware.requireRole('Owner'),
  upload.array('files', 5),
  controller.uploadAttachments,
);

router.post(
  '/',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrg,
  AuthMiddleware.requireRole('OWNER'),
  controller.create,
);

router.get(
  '/',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrg,
  AuthMiddleware.requireRole('Owner'),
  controller.listMyTickets,
);

router.get(
  '/admin/all',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  controller.adminList,
);

router.patch(
  '/admin/:id/resolve',
  AuthMiddleware.authenticate,
  AuthMiddleware.superAdminOnly,
  controller.resolve,
);

export default router;
