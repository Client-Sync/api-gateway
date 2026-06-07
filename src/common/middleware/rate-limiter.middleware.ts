import rateLimit from 'express-rate-limit';
import RedisStore from 'rate-limit-redis';
import { redis } from '../../config/redis.js';
import { AppError } from '../exceptions/app-error.js';

export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (...args: string[]) => (redis.call as any)(...args),
  }),
  handler: (req, res, next) => {
    next(
      new AppError(
        'Too many attempts from this IP, please try again after 15 minutes',
        429,
      ),
    );
  },
});

export const mutationRateLimiter = rateLimit({
  windowMs: 1 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  store: new RedisStore({
    sendCommand: (...args: string[]) => (redis.call as any)(...args),
  }),
  handler: (req, res, next) => {
    next(
      new AppError(
        'Too many requests from this IP, please try again after a minute',
        429,
      ),
    );
  },
});
