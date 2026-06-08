import { Logger } from '../../../common/logger/logger.js';
import { AppDataSource } from '../../../config/data-source.js';
import { ActivityLog } from '../entities/activity-log.entity.js';
import { NotificationService } from './notification.service.js';

const DEFAULT_AUDIT_RETENTION_DAYS = 90;
const DEFAULT_BILLING_RETENTION_DAYS = 365 * 7;

export class MaintenanceScheduler {
  private intervalHandle?: ReturnType<typeof setInterval>;

  startScheduler() {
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

  private async purgeActivityLogs() {
    try {
      const repo = AppDataSource.getRepository(ActivityLog);

      const billingCutoff = new Date(
        Date.now() - DEFAULT_BILLING_RETENTION_DAYS * 24 * 60 * 60 * 1000,
      );
      const generalCutoff = new Date(
        Date.now() - DEFAULT_AUDIT_RETENTION_DAYS * 24 * 60 * 60 * 1000,
      );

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

  private async purgeExpiredNotifications() {
    try {
      const notifService = new NotificationService();
      await notifService.purgeExpired();
    } catch (err) {
      Logger.error('[MaintenanceScheduler] Failed to purge notifications', err);
    }
  }
}
