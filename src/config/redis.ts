import { Redis, type RedisOptions } from 'ioredis';
import { env } from './env.js';
import { Logger } from '../common/logger/logger.js';

/**
 * Build the ioredis connection options.
 *
 * Priority:
 *   1. Sentinel mode — if REDIS_SENTINEL_HOSTS is set (comma-separated host:port list).
 *      Provides automatic failover: if the master goes down, Sentinel promotes a replica
 *      and ioredis reconnects transparently. Zero downtime on Redis primary failure.
 *
 *   2. Standalone mode — falls back to REDIS_URL.
 *      Suitable for local dev and single-node prod setups.
 */
function buildRedisOptions(): RedisOptions {
  const sentinelHostsRaw = env.db.redisSentinelHosts;

  if (sentinelHostsRaw) {
    const sentinels = sentinelHostsRaw.split(',').map((entry) => {
      const [host, portStr] = entry.trim().split(':');
      return { host: host.trim(), port: parseInt(portStr ?? '26379', 10) };
    });

    Logger.info(
      `[Redis] Using Sentinel mode — master="${env.db.redisSentinelName}" sentinels=${sentinels.map((s) => `${s.host}:${s.port}`).join(',')}`,
    );

    return {
      sentinels,
      name: env.db.redisSentinelName,
      password: env.db.redisSentinelPassword,
      // Retry strategy: exponential backoff capped at 2s
      sentinelRetryStrategy: (times: number) => Math.min(times * 100, 2000),
      maxRetriesPerRequest: null,
      enableOfflineQueue: true,
    };
  }

  // Standalone — parse REDIS_URL
  Logger.info(`[Redis] Using standalone mode — ${env.db.redisUrl}`);
  try {
    const url = new URL(env.db.redisUrl);
    return {
      host: url.hostname || 'localhost',
      port: parseInt(url.port, 10) || 6379,
      password: url.password || undefined,
      db: parseInt(url.pathname?.slice(1) || '0', 10),
      maxRetriesPerRequest: null,
      retryStrategy: (times: number) => Math.min(times * 50, 2000),
    };
  } catch {
    return {
      host: 'localhost',
      port: 6379,
      maxRetriesPerRequest: null,
      retryStrategy: (times: number) => Math.min(times * 50, 2000),
    };
  }
}

const redis = new Redis(buildRedisOptions());

redis.on('connect', () => Logger.info('[Redis] Connected'));
redis.on('ready', () => Logger.info('[Redis] Ready'));
redis.on('error', (err: Error) => Logger.error('[Redis] Error:', err.message));
redis.on('reconnecting', () => Logger.warn('[Redis] Reconnecting…'));

// Sentinel-specific events
redis.on(
  '+switch-master',
  (
    master: string,
    oldHost: string,
    oldPort: number,
    newHost: string,
    newPort: number,
  ) => {
    Logger.warn(
      `[Redis] Sentinel: master switched from ${oldHost}:${oldPort} to ${newHost}:${newPort}`,
    );
  },
);

export { redis };
