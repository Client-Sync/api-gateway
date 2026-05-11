import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { ValidateMiddleware } from '../../../common/middleware/validate.middleware.js';
import { AuthController } from '../controllers/auth.controller.js';
import { AuthValidation } from '../validations/auth.validation.js';
import { authRateLimiter } from '../../../common/middleware/rate-limiter.middleware.js';

const router = Router();
const controller = new AuthController();

router.post(
  '/register',
  authRateLimiter,
  ValidateMiddleware.validate(AuthValidation.register),
  controller.register.bind(controller),
);

router.post(
  '/login',
  authRateLimiter,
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
  authRateLimiter,
  ValidateMiddleware.validate(AuthValidation.verifyEmail),
  controller.verifyEmail.bind(controller),
);

router.post(
  '/resend-otp',
  authRateLimiter,
  ValidateMiddleware.validate(AuthValidation.emailOnly),
  controller.resendVerificationOtp.bind(controller),
);

router.post(
  '/forgot-password',
  authRateLimiter,
  ValidateMiddleware.validate(AuthValidation.emailOnly),
  controller.forgotPassword.bind(controller),
);

router.post(
  '/reset-password',
  authRateLimiter,
  ValidateMiddleware.validate(AuthValidation.resetPassword),
  controller.resetPassword.bind(controller),
);

export default router;
