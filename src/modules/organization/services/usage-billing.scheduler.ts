import { AppDataSource } from '../../../config/data-source.js';
import { Organization } from '../entities/organization.entity.js';
import { usageAggregationQueue } from '../../../config/queue.js';
import { Logger } from '../../../common/logger/logger.js';

export class UsageBillingScheduler {
  /**
   * Queue usage aggregation jobs for all active organizations.
   */
  async queueUsageAggregation(): Promise<void> {
    try {
      Logger.info('[BillingScheduler] Querying organizations for metered billing sync...');
      const orgRepo = AppDataSource.getRepository(Organization);
      const orgs = await orgRepo.find({ select: { id: true } });

      for (const org of orgs) {
        await usageAggregationQueue.add(
          'aggregate',
          { organizationId: org.id },
          {
            attempts: 3,
            backoff: { type: 'exponential', delay: 5000 },
            removeOnComplete: true,
          }
        );
      }
      Logger.info(`[BillingScheduler] Queued usage-aggregation jobs for ${orgs.length} organizations.`);
    } catch (err) {
      Logger.error('[BillingScheduler] Failed to queue usage aggregation jobs:', err);
    }
  }

  /**
   * Start the daily interval scheduler.
   */
  startScheduler(): void {
    // Run 30 seconds after server boot
    setTimeout(() => {
      this.queueUsageAggregation();
    }, 30000);

    // Run every 24 hours (86400000 ms)
    setInterval(() => {
      this.queueUsageAggregation();
    }, 86400000);

    Logger.info('[BillingScheduler] Metered usage billing scheduler registered successfully.');
  }
}
