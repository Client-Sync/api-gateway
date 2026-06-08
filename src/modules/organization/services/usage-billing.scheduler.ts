import { Logger } from '../../../common/logger/logger.js';
import { AppDataSource } from '../../../config/data-source.js';
import { usageAggregationQueue } from '../../../config/queue.js';
import { Organization } from '../entities/organization.entity.js';

export class UsageBillingScheduler {
  async queueUsageAggregation(): Promise<void> {
    try {
      Logger.info(
        '[BillingScheduler] Querying organizations for metered billing sync...',
      );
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
          },
        );
      }
      Logger.info(
        `[BillingScheduler] Queued usage-aggregation jobs for ${orgs.length} organizations.`,
      );
    } catch (err) {
      Logger.error(
        '[BillingScheduler] Failed to queue usage aggregation jobs:',
        err,
      );
    }
  }

  startScheduler(): void {
    setTimeout(() => {
      this.queueUsageAggregation();
    }, 30000);

    setInterval(() => {
      this.queueUsageAggregation();
    }, 86400000);

    Logger.info(
      '[BillingScheduler] Metered usage billing scheduler registered successfully.',
    );
  }
}
