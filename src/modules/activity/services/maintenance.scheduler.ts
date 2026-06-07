import { LessThan } from 'typeorm';
import { AppDataSource } from '../../../config/data-source.js';
import { ActivityLog } from '../entities/activity-log.entity.js';
import { Logger } from '../../../common/logger/logger.js';
import { NotificationService } from './notification.service.js';

const DEFAULT_AUDIT_RETENTION_DAYS = 90;
const DEFAULT_BILLING_RETENTION_DAYS = 365 * 7; // 7 years (legal requirement)

export class MaintenanceScheduler {
  private intervalHandle?: ReturnType<typeof setInterval>;

  startScheduler() {
    // Run once at startup and then every 24h
    this.runAll();
    this.intervalHandle = setInterval(() => this.runAll(), 24 * 60 * 60 * 1000);
    Logger.info('[MaintenanceScheduler] Started (runs every 24h)');
  }

  stopScheduler() {
    if (this.intervalHandle) clearInterval(this.intervalHandle);
  }

  private async runAll() {
    await Promise.allSettled([
      this.purgeActivityLogs(),
      this.purgeExpiredNotifications(),
    ]);
  }

  /** Delete activity logs older than retention window */
  private async purgeActivityLogs() {
    try {
      const repo = AppDataSource.getRepository(ActivityLog);

      // Billing/financial events are kept for 7 years
      const billingCutoff = new Date(
        Date.now() - DEFAULT_BILLING_RETENTION_DAYS * 24 * 60 * 60 * 1000,
      );
      const generalCutoff = new Date(
        Date.now() - DEFAULT_AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000,
      );

      // Delete non-billing logs older than 90 days
      const generalResult = await repo
        .createQueryBuilder()
        .delete()
        .where(
          'created_at < :cutoff AND resource_type NOT IN (:...billingTypes)',
          {
            cutoff: generalCutoff,
            billingTypes: ['BILLING', 'SUBSCRIPTION', 'PAYMENT'],
          },
        )
        .execute();

      // Delete billing logs older than 7 years
      const billingResult = await repo
        .createQueryBuilder()
        .delete()
        .where('created_at < :cutoff AND resource_type IN (:...billingTypes)', {
          cutoff: billingCutoff,
          billingTypes: ['BILLING', 'SUBSCRIPTION', 'PAYMENT'],
        })
        .execute();

      Logger.info(
        `[MaintenanceScheduler] Purged ${generalResult.affected ?? 0} general + ${billingResult.affected ?? 0} billing audit logs`,
      );
    } catch (err) {
      Logger.error('[MaintenanceScheduler] Failed to purge activity logs', err);
    }
  }

  /** Delete notifications past their TTL */
  private async purgeExpiredNotifications() {
    try {
      const notifService = new NotificationService();
      await notifService.purgeExpired();
    } catch (err) {
      Logger.error('[MaintenanceScheduler] Failed to purge notifications', err);
    }
  }
}
