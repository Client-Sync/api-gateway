import { z } from 'zod';

export class AuthValidation {
  static register = z.object({
    name: z
      .string()
      .min(2, 'Name must be at least 2 characters')
      .max(255, 'Name must be at most 255 characters')
      .trim(),
    email: z
      .string()
      .email('Invalid email address')
      .max(255)
      .trim()
      .toLowerCase(),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be at most 128 characters')
      .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
      .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
      .regex(/[0-9]/, 'Password must contain at least one number'),
  });

  static login = z.object({
    email: z.string().email().trim().toLowerCase(),
    password: z.string().min(1, 'Password is required'),
    rememberMe: z.boolean().optional(),
  });

  static refreshToken = z.object({
    refreshToken: z.string().min(1, 'Refresh token is required'),
  });

  static verifyEmail = z.object({
    email: z.string().email().trim().toLowerCase(),
    otp: z.string().length(6, 'OTP must be exactly 6 characters'),
  });

  static emailOnly = z.object({
    email: z.string().email().trim().toLowerCase(),
  });

  static resetPassword = z.object({
    token: z.string().min(1, 'Token is required'),
    password: z
      .string()
      .min(8, 'Password must be at least 8 characters')
      .max(128, 'Password must be at most 128 characters')
      .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
      .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
      .regex(/[0-9]/, 'Password must contain at least one number'),
  });
}
