import Stripe from 'stripe';
import { Logger } from '../../../common/logger/logger.js';
import { AppDataSource } from '../../../config/data-source.js';
import { env } from '../../../config/env.js';
import { Subscription } from '../entities/subscription.entity.js';

export class UsageBillingService {
  private stripe: Stripe;
  private subRepo = AppDataSource.getRepository(Subscription);

  constructor() {
    this.stripe = new Stripe(env.stripe.secretKey, {
      apiVersion: '2024-12-18.acacia' as any,
    });
  }

  async reportSeatUsage(
    organizationId: string,
    currentSeats: number,
  ): Promise<void> {
    try {
      const sub = await this.subRepo.findOne({ where: { organizationId } });
      if (!sub?.stripeSubscriptionId) return;

      const plan = await this.getPlanLimits(sub.plan);
      const overageSeats = Math.max(0, currentSeats - plan.includedSeats);

      if (overageSeats === 0) return;

      const stripeSub = await this.stripe.subscriptions.retrieve(
        sub.stripeSubscriptionId,
      );
      const meteredItem = stripeSub.items?.data?.find(
        (item: Stripe.SubscriptionItem) =>
          item.price?.recurring?.usage_type === 'metered',
      );

      if (!meteredItem) {
        Logger.warn(
          `[UsageBilling] No metered subscription item found for org ${organizationId}`,
        );
        return;
      }

      await (this.stripe as any).subscriptionItems.createUsageRecord(
        meteredItem.id,
        {
          quantity: overageSeats,
          timestamp: Math.floor(Date.now() / 1000),
          action: 'set',
        },
      );

      Logger.info(
        `[UsageBilling] Reported ${overageSeats} overage seats for org ${organizationId}`,
      );
    } catch (err) {
      Logger.error(
        `[UsageBilling] Failed to report seat usage for org ${organizationId}`,
        err,
      );
    }
  }

  async reportStorageUsage(
    organizationId: string,
    totalStorageBytes: number,
  ): Promise<void> {
    try {
      const sub = await this.subRepo.findOne({ where: { organizationId } });
      if (!sub?.stripeSubscriptionId) return;

      const plan = await this.getPlanLimits(sub.plan);
      const totalStorageGb = totalStorageBytes / (1024 * 1024 * 1024);
      const includedStorageGb = plan.includedStorageMb / 1024;
      const overageGb = Math.max(
        0,
        Math.ceil(totalStorageGb - includedStorageGb),
      );

      if (overageGb === 0) return;

      const stripeSub = await this.stripe.subscriptions.retrieve(
        sub.stripeSubscriptionId,
      );
      const storageItem = stripeSub.items?.data?.find(
        (item: Stripe.SubscriptionItem) =>
          item.price?.recurring?.usage_type === 'metered' &&
          (item.price?.metadata as Record<string, string> | undefined)?.type ===
            'storage_overage',
      );

      if (!storageItem) {
        Logger.warn(
          `[UsageBilling] No storage metered item found for org ${organizationId}`,
        );
        return;
      }

      await (this.stripe as any).subscriptionItems.createUsageRecord(
        storageItem.id,
        {
          quantity: overageGb,
          timestamp: Math.floor(Date.now() / 1000),
          action: 'set',
        },
      );

      Logger.info(
        `[UsageBilling] Reported ${overageGb}GB overage storage for org ${organizationId}`,
      );
    } catch (err) {
      Logger.error(
        `[UsageBilling] Failed to report storage usage for org ${organizationId}`,
        err,
      );
    }
  }

  async getUsageSummary(organizationId: string): Promise<{
    seats: { current: number; included: number; overage: number };
    storage: { currentMb: number; includedMb: number; overageMb: number };
  }> {
    const sub = await this.subRepo.findOne({ where: { organizationId } });
    const plan = await this.getPlanLimits(sub?.plan || 'FREE');

    const { OrganizationMember } =
      await import('../entities/organization-member.entity.js');
    const memberRepo = AppDataSource.getRepository(OrganizationMember);
    const currentSeats = await memberRepo.count({
      where: { organizationId },
    });

    const { ProjectFile } =
      await import('../../project/entities/project-file.entity.js');
    const fileRepo = AppDataSource.getRepository(ProjectFile);
    const storageResult = await fileRepo
      .createQueryBuilder('file')
      .select('COALESCE(SUM(file.size), 0)', 'totalBytes')
      .where('file.organizationId = :organizationId', { organizationId })
      .getRawOne();
    const currentStorageMb = Math.ceil(
      (storageResult?.totalBytes || 0) / (1024 * 1024),
    );

    return {
      seats: {
        current: currentSeats,
        included: plan.includedSeats,
        overage: Math.max(0, currentSeats - plan.includedSeats),
      },
      storage: {
        currentMb: currentStorageMb,
        includedMb: plan.includedStorageMb,
        overageMb: Math.max(0, currentStorageMb - plan.includedStorageMb),
      },
    };
  }

  private async getPlanLimits(planName: string): Promise<{
    includedSeats: number;
    includedStorageMb: number;
  }> {
    try {
      const { Plan } = await import('../entities/plan.entity.js');
      const planRepo = AppDataSource.getRepository(Plan);
      const plan = await planRepo.findOne({ where: { name: planName } as any });
      if (plan) {
        return {
          includedSeats: plan.includedSeats || 3,
          includedStorageMb: plan.includedStorageMb || 500,
        };
      }
    } catch {}

    const defaults: Record<
      string,
      { includedSeats: number; includedStorageMb: number }
    > = {
      FREE: { includedSeats: 3, includedStorageMb: 512 },
      STARTER: { includedSeats: 10, includedStorageMb: 10240 },
      PRO: { includedSeats: 999999, includedStorageMb: 51200 },
      ENTERPRISE: { includedSeats: 999999, includedStorageMb: 512000 },
    };
    return defaults[planName] || defaults.FREE;
  }
}
