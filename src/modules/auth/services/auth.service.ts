import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { env } from '../../../config/env.js';
import { AuthRepository } from '../repositories/auth.repository.js';
import { EmailService } from '../../../common/services/email.service.js';
import { InvitationService } from '../../organization/services/invitation.service.js';
import { OrganizationService } from '../../organization/services/organization.service.js';
import {
  addMinutes,
  addHours,
  addDays,
  isBefore,
  differenceInDays,
} from 'date-fns';

const BCRYPT_ROUNDS = 12;

interface TokenPair {
  accessToken: string;
  refreshToken: string;
}

interface AuthResponse {
  user: {
    id: string;
    name: string;
    email: string;
    isSuperAdmin: boolean;
    isEmailVerified: boolean;
    avatarUrl?: string | null;
  };
  tokens?: TokenPair;
}

export class AuthService extends BaseService {
  private readonly emailService = new EmailService();

  constructor(private readonly authRepo = new AuthRepository()) {
    super();
  }

  private generateOtp(): string {
    return Math.floor(100000 + Math.random() * 900000).toString();
  }

  private generateToken(): string {
    return crypto.randomBytes(32).toString('hex');
  }

  register = (data: {
    name: string;
    email: string;
    password: string;
    invitationToken?: string;
  }) =>
    this.safeExecute(async (): Promise<AuthResponse> => {
      const existing = await this.authRepo.findByEmail(data.email);
      if (existing) {
        throw new AppError('Email already in use', 409);
      }

      const hashedPassword = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

      const user = await this.authRepo.createUser({
        name: data.name,
        email: data.email,
        password: hashedPassword,
      });

      if (data.invitationToken) {
        const invitationService = new InvitationService();
        try {
          await invitationService.accept(data.invitationToken, user.id);

          await this.authRepo.updateUser(user.id, { isEmailVerified: true });
          user.isEmailVerified = true;
        } catch (error: any) {
          this.logger.error('Failed to accept invitation', error);
          // CRITICAL: If a token was provided but is invalid, we must abort or at least inform the user.
          // Since the user is already created, we should ideally delete them or throw here so they know.
          throw new AppError(
            `Invitation Error: ${error.message || 'Invalid token'}`,
            400,
          );
        }
      } else {
        const orgService = new OrganizationService();
        const slug = `${data.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${crypto.randomBytes(3).toString('hex')}`;
        await orgService.createOrganization(
          {
            name: `${data.name}'s Workspace`,
            slug: slug,
          },
          user.id,
        );
      }

      if (!user.isEmailVerified) {
        const otp = this.generateOtp();
        const otpExpiresAt = addMinutes(new Date(), 15);

        await this.authRepo.updateUser(user.id, {
          verificationOtp: otp,
          otpExpiresAt,
        });

        await this.emailService.sendVerificationEmail(user.email, otp);
      }

      this.logger.info(`User registered: ${user.id}`);

      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          isSuperAdmin: user.isSuperAdmin,
          isEmailVerified: user.isEmailVerified,
          avatarUrl: user.avatarUrl,
        },
      };
    }, 'AuthService.register');

  login = (data: {
    email: string;
    password: string;
    rememberMe?: boolean;
    deviceId?: string;
  }) =>
    this.safeExecute(async (): Promise<AuthResponse> => {
      const user = await this.authRepo.findByEmailWithPassword(data.email);

      if (!user) {
        throw new AppError('Invalid email or password', 401);
      }

      const isValid = await bcrypt.compare(data.password, user.password);

      if (!isValid) {
        throw new AppError('Invalid email or password', 401);
      }

      if (!user.isEmailVerified) {
        throw new AppError('EMAIL_NOT_VERIFIED', 403);
      }

      const tokens = await this.generateTokens(
        user.id,
        user.email,
        user.name,
        user.isSuperAdmin,
        data.rememberMe,
        data.deviceId,
      );

      this.logger.info(`User logged in: ${user.id}`);

      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          isSuperAdmin: user.isSuperAdmin,
          isEmailVerified: user.isEmailVerified,
          avatarUrl: user.avatarUrl,
        },
        tokens,
      };
    }, 'AuthService.login');

  verifyEmail = (data: { email: string; otp: string; deviceId?: string }) =>
    this.safeExecute(async (): Promise<AuthResponse> => {
      const user = await this.authRepo.findByEmailWithOtp(data.email);

      if (!user) {
        throw new AppError('User not found', 404);
      }

      if (user.isEmailVerified) {
        throw new AppError('Email already verified', 400);
      }

      if (user.isLocked) {
        throw new AppError(
          'Account is locked due to too many failed attempts. Please resend a new code.',
          403,
        );
      }

      if (user.verificationOtp !== data.otp) {
        const attempts = (user.otpAttempts || 0) + 1;
        const isLocked = attempts >= 5;

        await this.authRepo.updateUser(user.id, {
          otpAttempts: attempts,
          isLocked,
        });

        if (isLocked) {
          throw new AppError(
            'Account locked due to too many failed attempts. Please resend a new code.',
            403,
          );
        }

        throw new AppError('Invalid verification code', 400);
      }

      if (!user.otpExpiresAt || isBefore(user.otpExpiresAt, new Date())) {
        throw new AppError('Verification code expired', 400);
      }

      await this.authRepo.updateUser(user.id, {
        isEmailVerified: true,
        verificationOtp: null,
        otpExpiresAt: null,
        otpAttempts: 0,
        isLocked: false,
      });

      const tokens = await this.generateTokens(
        user.id,
        user.email,
        user.name,
        user.isSuperAdmin,
        false,
        data.deviceId,
      );

      this.logger.info(`User email verified: ${user.id}`);

      return {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          isSuperAdmin: user.isSuperAdmin,
          isEmailVerified: true,
          avatarUrl: user.avatarUrl,
        },
        tokens,
      };
    }, 'AuthService.verifyEmail');

  resendVerificationOtp = (data: { email: string }) =>
    this.safeExecute(async () => {
      const user = await this.authRepo.findByEmail(data.email);

      if (!user) {
        return { message: 'If the email exists, an OTP has been sent.' };
      }

      if (user.isEmailVerified) {
        throw new AppError('Email is already verified', 400);
      }

      const otp = this.generateOtp();
      const otpExpiresAt = addMinutes(new Date(), 15);

      await this.authRepo.updateUser(user.id, {
        verificationOtp: otp,
        otpExpiresAt,
        otpAttempts: 0,
        isLocked: false,
      });

      await this.emailService.sendVerificationEmail(user.email, otp);

      this.logger.info(`Verification OTP resent to: ${user.id}`);

      return { message: 'OTP resent successfully' };
    }, 'AuthService.resendVerificationOtp');

  forgotPassword = (data: { email: string }) =>
    this.safeExecute(async () => {
      const user = await this.authRepo.findByEmail(data.email);

      if (!user) {
        return { message: 'If the email exists, a reset link has been sent.' };
      }

      const token = this.generateToken();
      const resetPasswordExpiresAt = addHours(new Date(), 1);

      await this.authRepo.updateUser(user.id, {
        resetPasswordToken: token,
        resetPasswordExpiresAt,
      });

      await this.emailService.sendPasswordResetEmail(user.email, token);

      this.logger.info(`Password reset link sent to: ${user.id}`);

      return { message: 'Password reset link sent' };
    }, 'AuthService.forgotPassword');

  resetPassword = (data: { token: string; password: string }) =>
    this.safeExecute(async () => {
      const user = await this.authRepo.findByResetToken(data.token);

      if (!user) {
        throw new AppError('Invalid or expired reset token', 400);
      }

      if (
        !user.resetPasswordExpiresAt ||
        isBefore(user.resetPasswordExpiresAt, new Date())
      ) {
        throw new AppError('Reset token has expired', 400);
      }

      const hashedPassword = await bcrypt.hash(data.password, BCRYPT_ROUNDS);

      await this.authRepo.updateUser(user.id, {
        password: hashedPassword,
        resetPasswordToken: null,
        resetPasswordExpiresAt: null,
      });

      await this.authRepo.revokeAllUserTokens(user.id);

      this.logger.info(`Password reset successfully for: ${user.id}`);

      return { message: 'Password reset successfully' };
    }, 'AuthService.resetPassword');

  refreshToken = (token: string, deviceId?: string) =>
    this.safeExecute(async () => {
      const storedToken = await this.authRepo.findValidRefreshToken(token);

      if (!storedToken) {
        throw new AppError('Invalid or expired refresh token', 401);
      }

      try {
        jwt.verify(token, env.jwt.refreshSecret);
      } catch {
        await this.authRepo.revokeRefreshToken(storedToken.id);
        throw new AppError('Invalid refresh token', 401);
      }

      const isRememberMe =
        differenceInDays(storedToken.expiresAt, new Date()) >= 1;

      await this.authRepo.revokeRefreshToken(storedToken.id);

      const user = storedToken.user;
      const tokens = await this.generateTokens(
        user.id,
        user.email,
        user.name,
        user.isSuperAdmin,
        isRememberMe,
        deviceId || storedToken.deviceId,
      );

      this.logger.info(`Token refreshed for user: ${user.id}`);

      return { tokens };
    }, 'AuthService.refreshToken');

  logout = (token: string) =>
    this.safeExecute(async () => {
      const storedToken = await this.authRepo.findValidRefreshToken(token);

      if (storedToken) {
        await this.authRepo.revokeRefreshToken(storedToken.id);
        this.logger.info(`User logged out: ${storedToken.userId}`);
      }
    }, 'AuthService.logout');

  getMe = (userId: string) =>
    this.safeExecute(async () => {
      const user = await this.authRepo.findUserById(userId);

      if (!user) {
        throw new AppError('User not found', 404);
      }

      return {
        id: user.id,
        name: user.name,
        email: user.email,
        isSuperAdmin: user.isSuperAdmin,
        isEmailVerified: user.isEmailVerified,
        avatarUrl: user.avatarUrl,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt,
      };
    }, 'AuthService.getMe');

  private async generateTokens(
    userId: string,
    email: string,
    name: string,
    isSuperAdmin: boolean,
    rememberMe = false,
    deviceId?: string | null,
  ): Promise<TokenPair> {
    const payload = { id: userId, email, name, isSuperAdmin };

    const accessToken = jwt.sign(payload, env.jwt.accessSecret, {
      expiresIn: env.jwt.accessExpiresIn as jwt.SignOptions['expiresIn'],
    });

    const refreshToken = jwt.sign({ id: userId }, env.jwt.refreshSecret, {
      expiresIn: env.jwt.refreshExpiresIn as jwt.SignOptions['expiresIn'],
    });

    const expiresAt = rememberMe
      ? addDays(new Date(), 30)
      : addHours(new Date(), 24);

    await this.authRepo.createRefreshToken({
      token: refreshToken,
      userId,
      expiresAt,
      deviceId,
    });

    return { accessToken, refreshToken };
  }
}
