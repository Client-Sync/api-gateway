import { NextFunction, Request, Response } from 'express';
import { redis } from '../../config/redis.js';
import { AppError } from '../exceptions/app-error.js';

const WINDOW_SECONDS = 60;
const MAX_REQUESTS_PER_WINDOW = 300;

export async function orgRateLimiter(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const orgId = req.organizationId || req.headers['x-organization-id'];
  if (!orgId) return next();

  const key = `org-ratelimit:${orgId}`;

  try {
    const current = await redis.incr(key);

    if (current === 1) {
      await redis.expire(key, WINDOW_SECONDS);
    }

    res.setHeader('X-RateLimit-Org-Limit', MAX_REQUESTS_PER_WINDOW);
    res.setHeader(
      'X-RateLimit-Org-Remaining',
      Math.max(0, MAX_REQUESTS_PER_WINDOW - current),
    );

    if (current > MAX_REQUESTS_PER_WINDOW) {
      const ttl = await redis.ttl(key);
      res.setHeader('Retry-After', ttl);
      return next(
        new AppError(
          `Your organization has exceeded ${MAX_REQUESTS_PER_WINDOW} requests per minute. Please slow down.`,
          429,
        ),
      );
    }

    next();
  } catch {
    next();
  }
}
