import { Response } from 'express';
import { env } from '../../config/env.js';

const IS_PROD = env.isProduction;

const ACCESS_COOKIE = 'cs_access';
const REFRESH_COOKIE = 'cs_refresh';

// 15 minutes in milliseconds
const ACCESS_TTL_MS = 15 * 60 * 1000;
// 7 days in milliseconds
const REFRESH_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export function setAuthCookies(
  res: Response,
  accessToken: string,
  refreshToken: string,
) {
  const base = {
    httpOnly: true,
    secure: IS_PROD,
    sameSite: (IS_PROD ? 'strict' : 'lax') as 'strict' | 'lax',
    path: '/',
  };

  res.cookie(ACCESS_COOKIE, accessToken, {
    ...base,
    maxAge: ACCESS_TTL_MS,
  });

  res.cookie(REFRESH_COOKIE, refreshToken, {
    ...base,
    maxAge: REFRESH_TTL_MS,
    // Refresh cookie is only accessible on the /auth/refresh endpoint
    path: '/api/v1/auth/refresh',
  });
}

export function clearAuthCookies(res: Response) {
  res.clearCookie(ACCESS_COOKIE, { path: '/' });
  res.clearCookie(REFRESH_COOKIE, { path: '/api/v1/auth/refresh' });
}

export function getRefreshTokenFromRequest(req: {
  cookies?: Record<string, string>;
  body?: { refreshToken?: string };
}): string | undefined {
  // Cookie takes priority over body (more secure)
  return req.cookies?.[REFRESH_COOKIE] || req.body?.refreshToken;
}

export function getAccessTokenFromRequest(req: {
  cookies?: Record<string, string>;
  headers?: Record<string, string | string[] | undefined>;
}): string | undefined {
  // Cookie takes priority; fall back to Authorization header for API clients
  if (req.cookies?.[ACCESS_COOKIE]) return req.cookies[ACCESS_COOKIE];
  const authHeader = req.headers?.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    return authHeader.slice(7);
  }
  return undefined;
}
