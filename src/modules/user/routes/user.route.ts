import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { upload } from '../../../common/middleware/upload.middleware.js';
import { ValidateMiddleware } from '../../../common/middleware/validate.middleware.js';

import { UserController } from '../controllers/user.controller.js';
import { UserValidation } from '../validations/user.validation.js';
import { GDPRController } from '../controllers/gdpr.controller.js';
import { Container } from '../../../common/services/container.js';

const router = Router();
const controller = new UserController();
const gdprController = Container.resolve(GDPRController);

router.use(AuthMiddleware.authenticate);

router.get(
  '/',
  AuthMiddleware.superAdminOnly,
  controller.getUsers.bind(controller),
);

router.post(
  '/avatar',
  upload.single('avatar'),
  controller.uploadAvatar.bind(controller),
);

router.patch(
  '/profile',
  ValidateMiddleware.validate(UserValidation.update),
  controller.updateProfile.bind(controller),
);

router.get('/me/export', gdprController.exportData);
router.delete('/me/data', gdprController.deleteData);

router.get('/:id', controller.getUserById.bind(controller));

router.patch(
  '/:id',
  ValidateMiddleware.validate(UserValidation.update),
  controller.updateUser.bind(controller),
);

router.delete(
  '/:id',
  AuthMiddleware.superAdminOnly,
  controller.deleteUser.bind(controller),
);

export default router;
