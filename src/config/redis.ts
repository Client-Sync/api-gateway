import { Redis } from 'ioredis';
import { env } from './env.js';
import { Logger } from '../common/logger/logger.js';

const redis = new Redis(env.db.redisUrl, {
  maxRetriesPerRequest: null,
  retryStrategy: (times: number) => {
    const delay = Math.min(times * 50, 2000);
    return delay;
  },
});

redis.on('connect', () => {
  Logger.info('Redis connected successfully');
});

redis.on('error', (err: Error) => {
  Logger.error('Redis connection error:', err);
});

export { redis };
