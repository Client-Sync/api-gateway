import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { ValidateMiddleware } from '../../../common/middleware/validate.middleware.js';
import { AuthController } from '../controllers/auth.controller.js';
import { AuthValidation } from '../validations/auth.validation.js';

const router = Router();
const controller = new AuthController();

router.post(
  '/register',
  ValidateMiddleware.validate(AuthValidation.register),
  controller.register.bind(controller),
);

router.post(
  '/login',
  ValidateMiddleware.validate(AuthValidation.login),
  controller.login.bind(controller),
);

router.post(
  '/refresh',
  ValidateMiddleware.validate(AuthValidation.refreshToken),
  controller.refresh.bind(controller),
);

router.post(
  '/logout',
  ValidateMiddleware.validate(AuthValidation.refreshToken),
  controller.logout.bind(controller),
);

router.get(
  '/me',
  AuthMiddleware.authenticate,
  controller.getMe.bind(controller),
);

router.post(
  '/verify-email',
  ValidateMiddleware.validate(AuthValidation.verifyEmail),
  controller.verifyEmail.bind(controller),
);

router.post(
  '/resend-otp',
  ValidateMiddleware.validate(AuthValidation.emailOnly),
  controller.resendVerificationOtp.bind(controller),
);

router.post(
  '/forgot-password',
  ValidateMiddleware.validate(AuthValidation.emailOnly),
  controller.forgotPassword.bind(controller),
);

router.post(
  '/reset-password',
  ValidateMiddleware.validate(AuthValidation.resetPassword),
  controller.resetPassword.bind(controller),
);

export default router;
