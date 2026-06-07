import { Queue, Worker, Job } from 'bullmq';
import { Logger } from '../common/logger/logger.js';
import { env } from './env.js';

// ── Queue Definitions ────────────────────────────────────

/**
 * Build a BullMQ-compatible connection descriptor.
 * Mirrors the logic in redis.ts — Sentinel if configured, else standalone.
 * BullMQ accepts the same ioredis options object directly.
 */
function getRedisConnection(): Record<string, any> {
  const sentinelHostsRaw = env.db.redisSentinelHosts;

  if (sentinelHostsRaw) {
    const sentinels = sentinelHostsRaw.split(',').map((entry) => {
      const [host, portStr] = entry.trim().split(':');
      return { host: host.trim(), port: parseInt(portStr ?? '26379', 10) };
    });
    return {
      sentinels,
      name: env.db.redisSentinelName,
      password: env.db.redisSentinelPassword,
    };
  }

  try {
    const url = new URL(env.db.redisUrl);
    return {
      host: url.hostname || 'localhost',
      port: parseInt(url.port, 10) || 6379,
      password: url.password || undefined,
      db: parseInt(url.pathname?.slice(1) || '0', 10),
    };
  } catch {
    return { host: 'localhost', port: 6379 };
  }
}

const connection = getRedisConnection();

export const emailQueue = new Queue('email', { connection });
export const notificationQueue = new Queue('notification', { connection });
export const usageAggregationQueue = new Queue('usage-aggregation', {
  connection,
});
export const automationQueue = new Queue('automation', { connection });

// ── Processors ───────────────────────────────────────────

async function processEmailJob(job: Job) {
  const { EmailService } = await import('../common/services/email.service.js');
  const emailService = new EmailService();
  const { method, args } = job.data;

  try {
    // Dynamically call the specified email method
    const fn = (emailService as any)[method];
    if (typeof fn === 'function') {
      await fn.apply(emailService, args);
      Logger.info(`[EmailWorker] Sent: ${method} (job ${job.id})`);
    } else {
      Logger.error(`[EmailWorker] Unknown method: ${method}`);
    }
  } catch (err) {
    Logger.error(`[EmailWorker] Failed: ${method}`, err);
    throw err; // BullMQ will retry
  }
}

async function processNotificationJob(job: Job) {
  const { NotificationService } =
    await import('../modules/activity/services/notification.service.js');
  const notificationService = new NotificationService();

  try {
    await notificationService.create(job.data);
    Logger.info(`[NotificationWorker] Created notification (job ${job.id})`);
  } catch (err) {
    Logger.error(`[NotificationWorker] Failed`, err);
    throw err;
  }
}

async function processUsageAggregationJob(job: Job) {
  const { UsageCacheService } =
    await import('../common/services/usage-cache.service.js');
  const { organizationId } = job.data;

  try {
    // Force-refresh all usage metrics from DB into Redis
    await UsageCacheService.invalidateAll(organizationId);
    const storageBytes =
      await UsageCacheService.getStorageBytes(organizationId);
    await UsageCacheService.getMemberCount(organizationId);
    await UsageCacheService.getActiveProjectCount(organizationId);

    // Report storage usage to Stripe
    const { UsageBillingService } =
      await import('../modules/organization/services/usage-billing.service.js');
    await new UsageBillingService().reportStorageUsage(
      organizationId,
      storageBytes,
    );

    Logger.info(
      `[UsageWorker] Aggregated and reported usage for org ${organizationId}`,
    );
  } catch (err) {
    Logger.error(`[UsageWorker] Failed for org ${organizationId}`, err);
    throw err; // BullMQ will retry
  }
}

async function processAutomationJob(job: Job) {
  const { AutomationService } =
    await import('../modules/project/services/automation.service.js');
  const svc = new AutomationService();
  const { triggerType, taskId, organizationId, actorUserId, oldTaskSnapshot } =
    job.data;

  try {
    await svc.runAutomationsById(
      triggerType,
      taskId,
      organizationId,
      actorUserId,
      oldTaskSnapshot,
    );
    Logger.info(
      `[AutomationWorker] Processed trigger=${triggerType} task=${taskId} (job ${job.id})`,
    );
  } catch (err) {
    Logger.error(
      `[AutomationWorker] Failed trigger=${triggerType} task=${taskId}`,
      err,
    );
    throw err;
  }
}

// ── Worker Startup ───────────────────────────────────────

let emailWorker: Worker | null = null;
let notificationWorker: Worker | null = null;
let usageWorker: Worker | null = null;
let automationWorker: Worker | null = null;

export function startWorkers() {
  emailWorker = new Worker('email', processEmailJob, {
    connection,
    concurrency: 5,
    limiter: { max: 10, duration: 1000 },
  });

  notificationWorker = new Worker('notification', processNotificationJob, {
    connection,
    concurrency: 10,
  });

  usageWorker = new Worker('usage-aggregation', processUsageAggregationJob, {
    connection,
    concurrency: 3,
  });

  automationWorker = new Worker('automation', processAutomationJob, {
    connection,
    concurrency: 5,
  });

  const allWorkers = [
    emailWorker,
    notificationWorker,
    usageWorker,
    automationWorker,
  ];

  allWorkers.forEach((worker) => {
    worker.on('failed', (job, err) => {
      Logger.error(`[BullMQ] Job ${job?.id} in ${worker.name} failed:`, err);
    });
    worker.on('error', (err) => {
      Logger.error(`[BullMQ] Worker ${worker.name} error:`, err);
    });
  });

  Logger.info(
    '[BullMQ] All workers started (email, notification, usage-aggregation, automation)',
  );
}

export async function stopWorkers() {
  const workers = [
    emailWorker,
    notificationWorker,
    usageWorker,
    automationWorker,
  ].filter(Boolean) as Worker[];
  await Promise.all(workers.map((w) => w.close()));
  Logger.info('[BullMQ] All workers stopped');
}
