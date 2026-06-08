import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { Logger } from '../../../common/logger/logger.js';
import { AuthService } from '../services/auth.service.js';
import { ActivityService } from '../../activity/services/activity.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import { OrganizationMember } from '../../organization/entities/organization-member.entity.js';
import { User } from '../../user/entities/user.entity.js';
import {
  setAuthCookies,
  clearAuthCookies,
  getRefreshTokenFromRequest,
} from '../../../common/utils/auth-cookies.js';

export class AuthController extends BaseController {
  private readonly service = new AuthService();
  private readonly logger = Logger;

  private logAuthEvent = async (
    req: Request,
    email: string,
    action: string,
    status: 'SUCCESS' | 'FAILURE',
    userId?: string,
    metadata?: any,
  ) => {
    try {
      const activityService = new ActivityService();
      let orgId: string | undefined;
      let finalUserId = userId;

      if (!finalUserId && email) {
        const userRepo = AppDataSource.getRepository(User);
        const user = await userRepo.findOne({ where: { email } });
        if (user) {
          finalUserId = user.id;
        }
      }

      if (finalUserId) {
        const memberRepo = AppDataSource.getRepository(OrganizationMember);
        const member = await memberRepo.findOne({
          where: { userId: finalUserId },
        });
        orgId = member?.organizationId;
      }

      if (!orgId) {
        const orgRepo = AppDataSource.getRepository('organizations');
        const firstOrg = await orgRepo.findOne({ select: { id: true } as any });
        orgId = firstOrg?.id;
      }

      if (orgId) {
        const clientIp =
          (req.headers['x-forwarded-for'] as string) ||
          req.ip ||
          req.socket.remoteAddress;
        const userAgent = req.headers['user-agent'];

        await activityService.log({
          organizationId: orgId,
          userId: finalUserId,
          action,
          resourceType: 'AUTH',
          ipAddress: typeof clientIp === 'string' ? clientIp : undefined,
          userAgent,
          status,
          metadata: {
            email,
            ...metadata,
          },
        });
      }
    } catch (err) {
      this.logger.error('Failed to log auth event', err);
    }
  };

  register = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('POST /auth/register');

      const result = await this.service.register(req.body);

      await this.logAuthEvent(
        req,
        req.body.email,
        'USER_REGISTERED',
        'SUCCESS',
        result.user.id,
      );

      return this.sendResponse(res, result, 'Registration successful', 201);
    } catch (err: any) {
      await this.logAuthEvent(
        req,
        req.body.email,
        'USER_REGISTERED',
        'FAILURE',
        undefined,
        { error: err.message },
      );
      return next(err);
    }
  };

  login = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('POST /auth/login');

      const result = await this.service.login(req.body);

      // Set httpOnly cookies — tokens are NOT in the response body for browser clients.
      // API clients (mobile, third-party) still receive tokens in the body.
      setAuthCookies(
        res,
        result.tokens!.accessToken,
        result.tokens!.refreshToken,
      );

      await this.logAuthEvent(
        req,
        req.body.email,
        'USER_LOGIN_SUCCESS',
        'SUCCESS',
        result.user.id,
      );

      return this.sendResponse(res, result, 'Login successful', 200);
    } catch (err: any) {
      await this.logAuthEvent(
        req,
        req.body.email,
        'USER_LOGIN_FAILED',
        'FAILURE',
        undefined,
        { error: err.message },
      );
      return next(err);
    }
  };

  refresh = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('POST /auth/refresh');

      // Accept token from cookie (browser) or body (API clients)
      const refreshToken = getRefreshTokenFromRequest(req);
      const { deviceId } = req.body;

      if (!refreshToken) {
        return next(new AppError('Refresh token is required', 401));
      }

      const result = await this.service.refreshToken(refreshToken, deviceId);

      // Rotate cookies
      setAuthCookies(
        res,
        result.tokens.accessToken,
        result.tokens.refreshToken,
      );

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

      clearAuthCookies(res);

      const refreshToken = getRefreshTokenFromRequest(req);

      let userId: string | undefined;
      try {
        const tokenRepo = AppDataSource.getRepository('refresh_tokens');
        const storedToken = await tokenRepo.findOne({
          where: { token: refreshToken },
          select: { userId: true } as any,
        });
        userId = (storedToken as any)?.userId;
      } catch {}

      if (refreshToken) await this.service.logout(refreshToken);

      if (userId) {
        await this.logAuthEvent(req, '', 'USER_LOGOUT', 'SUCCESS', userId);
      }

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
      if (result?.tokens) {
        setAuthCookies(
          res,
          result.tokens.accessToken,
          result.tokens.refreshToken,
        );
      }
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
