import { AppDataSource } from '../../../config/data-source.js';
import { LessThan } from 'typeorm';
import {
  Subscription,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../../organization/entities/subscription.entity.js';
import { EmailService } from '../../../common/services/email.service.js';
import { NotificationService } from '../../activity/services/notification.service.js';
import { NotificationType } from '../../activity/entities/notification.entity.js';
import { OrganizationRepository } from '../../organization/repositories/organization.repository.js';
import { Logger } from '../../../common/logger/logger.js';
import { UsageCacheService } from '../../../common/services/usage-cache.service.js';

/**
 * Fix #16: Trial Expiration Scheduler
 *
 * Runs every hour to check for subscriptions where:
 *   - status = TRIALING
 *   - currentPeriodEnd < NOW
 *
 * Auto-downgrades them to FREE and notifies the org owner.
 *
 * Also sends a reminder email 3 days before trial expires.
 */
export class TrialExpirationService {
  private intervalId: ReturnType<typeof setInterval> | null = null;
  private readonly CHECK_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
  private readonly REMINDER_DAYS_BEFORE = 3;

  startScheduler() {
    Logger.info('[TrialExpiration] Scheduler started — checking every hour');
    // Run immediately on startup, then on interval
    this.checkExpiredTrials().catch((err) =>
      Logger.error('[TrialExpiration] Initial check failed:', err),
    );
    this.intervalId = setInterval(() => {
      this.checkExpiredTrials().catch((err) =>
        Logger.error('[TrialExpiration] Scheduled check failed:', err),
      );
    }, this.CHECK_INTERVAL_MS);
  }

  stopScheduler() {
    if (this.intervalId) {
      clearInterval(this.intervalId);
      this.intervalId = null;
      Logger.info('[TrialExpiration] Scheduler stopped');
    }
  }

  private async checkExpiredTrials() {
    const subRepo = AppDataSource.getRepository(Subscription);
    const now = new Date();

    // ── 1. Expire trials that have passed their period end ──
    const expiredTrials = await subRepo.find({
      where: {
        status: SubscriptionStatus.TRIALING,
        currentPeriodEnd: LessThan(now),
      },
    });

    for (const sub of expiredTrials) {
      try {
        Logger.info(
          `[TrialExpiration] Downgrading org ${sub.organizationId} from TRIALING to FREE`,
        );

        sub.plan = SubscriptionPlan.FREE;
        sub.status = SubscriptionStatus.ACTIVE;
        sub.cancelAtPeriodEnd = false;
        sub.isResourceLocked = false;
        await subRepo.save(sub);

        // Invalidate cached usage so limits recalculate against FREE
        await UsageCacheService.invalidateAll(sub.organizationId);

        // Notify owner
        await this.notifyTrialExpired(sub.organizationId);
      } catch (err) {
        Logger.error(
          `[TrialExpiration] Failed to downgrade org ${sub.organizationId}:`,
          err,
        );
      }
    }

    if (expiredTrials.length > 0) {
      Logger.info(
        `[TrialExpiration] Downgraded ${expiredTrials.length} expired trial(s)`,
      );
    }

    // ── 2. Send reminder for trials expiring in ≤3 days ──
    const reminderCutoff = new Date(
      now.getTime() + this.REMINDER_DAYS_BEFORE * 24 * 60 * 60 * 1000,
    );
    const upcomingExpiries = await subRepo.find({
      where: {
        status: SubscriptionStatus.TRIALING,
        currentPeriodEnd: LessThan(reminderCutoff),
      },
    });

    for (const sub of upcomingExpiries) {
      try {
        // Only send if not already expired (handled above)
        if (sub.currentPeriodEnd && sub.currentPeriodEnd > now) {
          await this.sendTrialReminder(sub);
        }
      } catch (err) {
        Logger.error(
          `[TrialExpiration] Failed to send reminder for org ${sub.organizationId}:`,
          err,
        );
      }
    }
  }

  private async notifyTrialExpired(organizationId: string) {
    try {
      const orgRepo = new OrganizationRepository();
      const owner = await orgRepo.findOwner(organizationId);
      if (!owner?.user) return;

      const emailService = new EmailService();
      const notificationService = new NotificationService();

      await emailService.sendTrialExpiredNotification(owner.user.email);

      await notificationService.create({
        userId: owner.userId,
        organizationId,
        type: NotificationType.SYSTEM,
        message:
          'Your trial has expired. You have been downgraded to the Free plan. Upgrade anytime to restore PRO features.',
        data: { trialExpired: true },
      });
    } catch (err) {
      Logger.error(`[TrialExpiration] Failed to notify org ${organizationId}:`, err);
    }
  }

  private async sendTrialReminder(sub: Subscription) {
    try {
      const orgRepo = new OrganizationRepository();
      const owner = await orgRepo.findOwner(sub.organizationId);
      if (!owner?.user) return;

      const daysLeft = Math.ceil(
        ((sub.currentPeriodEnd?.getTime() ?? 0) - Date.now()) / (24 * 60 * 60 * 1000),
      );

      const emailService = new EmailService();
      await emailService.sendTrialExpiringReminder(owner.user.email, daysLeft);
    } catch (err) {
      Logger.error(
        `[TrialExpiration] Failed to send reminder for org ${sub.organizationId}:`,
        err,
      );
    }
  }
}
