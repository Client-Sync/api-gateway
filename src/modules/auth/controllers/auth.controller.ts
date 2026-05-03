import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { Logger } from '../../../common/logger/logger.js';
import { AuthService } from '../services/auth.service.js';

export class AuthController extends BaseController {
  private readonly service = new AuthService();
  private readonly logger = Logger;

  register = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('POST /auth/register');

      const result = await this.service.register(req.body);

      return this.sendResponse(res, result, 'Registration successful', 201);
    } catch (err) {
      return next(err);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('POST /auth/login');

      const result = await this.service.login(req.body);

      return this.sendResponse(res, result, 'Login successful', 200);
    } catch (err) {
      return next(err);
    }
  };

  refresh = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('POST /auth/refresh');

      const { refreshToken, deviceId } = req.body;
      const result = await this.service.refreshToken(refreshToken, deviceId);

      return this.sendResponse(
        res,
        result,
        'Token refreshed successfully',
        200,
      );
    } catch (err) {
      return next(err);
    }
  };

  logout = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('POST /auth/logout');

      const { refreshToken } = req.body;
      await this.service.logout(refreshToken);

      return this.sendResponse(res, null, 'Logged out successfully', 200);
    } catch (err) {
      return next(err);
    }
  };

  getMe = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getMe(req.user!.id);

      return this.sendResponse(
        res,
        result,
        'Profile fetched successfully',
        200,
      );
    } catch (err) {
      return next(err);
    }
  };

  verifyEmail = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.verifyEmail(req.body);
      return this.sendResponse(res, result, 'Email verified successfully', 200);
    } catch (err) {
      return next(err);
    }
  };

  resendVerificationOtp = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const result = await this.service.resendVerificationOtp(req.body);
      return this.sendResponse(res, result, 'Verification OTP resent', 200);
    } catch (err) {
      return next(err);
    }
  };

  forgotPassword = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.forgotPassword(req.body);
      return this.sendResponse(res, result, 'Password reset link sent', 200);
    } catch (err) {
      return next(err);
    }
  };

  resetPassword = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.resetPassword(req.body);
      return this.sendResponse(res, result, 'Password reset successfully', 200);
    } catch (err) {
      return next(err);
    }
  };
}
