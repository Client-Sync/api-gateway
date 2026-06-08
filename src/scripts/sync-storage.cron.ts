import 'reflect-metadata';
import Stripe from 'stripe';
import { AppDataSource } from '../config/data-source.js';
import {
  Subscription,
  SubscriptionStatus,
} from '../modules/organization/entities/subscription.entity.js';
import { Plan } from '../modules/organization/entities/plan.entity.js';
import { ProjectFile } from '../modules/project/entities/project-file.entity.js';
import { env } from '../config/env.js';
import { Logger } from '../common/logger/logger.js';

const stripe = new Stripe(env.stripe.secretKey, {
  apiVersion: '2024-12-18.acacia' as any,
});

async function syncStorageUsage() {
  Logger.info('⚡ Starting nightly storage usage synchronization to Stripe...');

  try {
    if (!AppDataSource.isInitialized) {
      await AppDataSource.initialize();
    }

    const subRepo = AppDataSource.getRepository(Subscription);
    const planRepo = AppDataSource.getRepository(Plan);
    const fileRepo = AppDataSource.getRepository(ProjectFile);

    const activeSubscriptions = await subRepo.find({
      where: [
        { status: SubscriptionStatus.ACTIVE },
        { status: SubscriptionStatus.TRIALING },
      ],
    });

    Logger.info(
      `Found ${activeSubscriptions.length} active/trialing subscriptions to check.`,
    );

    for (const sub of activeSubscriptions) {
      try {
        if (!sub.stripeSubscriptionId) continue;

        const planDetails = await planRepo.findOne({
          where: { name: sub.plan },
        });
        if (!planDetails) continue;

        // Calculate storage usage
        const storageResult = await fileRepo
          .createQueryBuilder('file')
          .select('SUM(file.size)', 'totalBytes')
          .where('file.organizationId = :organizationId', {
            organizationId: sub.organizationId,
          })
          .getRawOne();
        const totalBytes = parseInt(storageResult?.totalBytes || '0', 10);

        const quotaMb = planDetails.includedStorageMb;
        const quotaBytes = quotaMb * 1024 * 1024;

        if (totalBytes > quotaBytes) {
          const overageBytes = totalBytes - quotaBytes;
          const overageGb = Math.ceil(overageBytes / (1024 * 1024 * 1024)); // Round up to nearest GB

          Logger.info(
            `Org ${sub.organizationId} has ${overageGb} GB storage overage.`,
          );

          // Retrieve Stripe subscription to find the storage item
          const stripeSub = await stripe.subscriptions.retrieve(
            sub.stripeSubscriptionId,
          );
          // Look for any metered storage item in the subscription
          // If we have a custom metered price ID mapped in env:
          const storageItem = stripeSub.items.data.find(
            (item) =>
              item.price.recurring?.usage_type === 'metered' ||
              item.price.nickname?.toLowerCase().includes('storage'),
          );

          if (storageItem) {
            await (stripe.subscriptionItems as any).createUsageRecord(
              storageItem.id,
              {
                quantity: overageGb,
                timestamp: Math.floor(Date.now() / 1000),
                action: 'set',
              },
            );
            Logger.info(
              `Successfully synced ${overageGb} GB to Stripe for Org ${sub.organizationId}.`,
            );
          } else {
            Logger.warn(
              `Stripe subscription ${sub.stripeSubscriptionId} has no metered storage item.`,
            );
          }
        }
      } catch (subErr: any) {
        Logger.error(
          `Error syncing storage for Org ${sub.organizationId}: ${subErr.message}`,
        );
      }
    }

    Logger.info('✅ Nightly storage usage synchronization completed!');
  } catch (err: any) {
    Logger.error(`Storage sync cron failed: ${err.message}`);
  }
}

// Allow direct execution
if (process.argv[1].endsWith('sync-storage.cron.ts')) {
  syncStorageUsage()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}

export { syncStorageUsage };
