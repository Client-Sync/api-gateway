import { Logger } from '../../../common/logger/logger.js';
import { AppDataSource } from '../../../config/data-source.js';
import { env } from '../../../config/env.js';
import { PushSubscription } from '../entities/push-subscription.entity.js';

export class PushNotificationService {
  private repo = AppDataSource.getRepository(PushSubscription);
  private webPush: typeof import('web-push') | null = null;
  private ready = false;

  constructor() {
    this.init().catch(() => {});
  }

  private async init() {
    if (!env.webPush.vapidPublicKey || !env.webPush.vapidPrivateKey) {
      Logger.warn('[Push] VAPID keys not configured — Web Push is disabled');
      return;
    }

    try {
      const wp = await import('web-push');
      this.webPush = wp.default ?? wp;
      this.webPush.setVapidDetails(
        env.webPush.vapidSubject,
        env.webPush.vapidPublicKey,
        env.webPush.vapidPrivateKey,
      );
      this.ready = true;
      Logger.info('[Push] Web Push initialised (VAPID ready)');
    } catch (err) {
      Logger.warn(
        '[Push] web-push package not installed — run pnpm install to enable Web Push',
      );
    }
  }

  async subscribe(
    userId: string,
    subscription: { endpoint: string; keys: { p256dh: string; auth: string } },
    userAgent?: string,
  ) {
    const existing = await this.repo.findOne({
      where: { endpoint: subscription.endpoint },
    });

    if (existing) {
      existing.userId = userId;
      existing.p256dh = subscription.keys.p256dh;
      existing.auth = subscription.keys.auth;
      if (userAgent) existing.userAgent = userAgent;
      return this.repo.save(existing);
    }

    const sub = this.repo.create({
      userId,
      endpoint: subscription.endpoint,
      p256dh: subscription.keys.p256dh,
      auth: subscription.keys.auth,
      userAgent,
    });
    return this.repo.save(sub);
  }

  async unsubscribe(userId: string, endpoint: string) {
    await this.repo.delete({ userId, endpoint });
  }

  async unsubscribeAll(userId: string) {
    await this.repo.delete({ userId });
  }

  async listByUser(userId: string) {
    return this.repo.find({ where: { userId } });
  }

  async sendToUser(
    userId: string,
    payload: { title: string; body: string; url?: string; icon?: string },
  ) {
    if (!this.ready) return;

    const subscriptions = await this.repo.find({ where: { userId } });
    if (!subscriptions.length) return;

    const payloadJson = JSON.stringify(payload);
    const toRemove: string[] = [];

    await Promise.allSettled(
      subscriptions.map(async (sub) => {
        try {
          await this.webPush!.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payloadJson,
          );
        } catch (err: unknown) {
          const statusCode = (err as { statusCode?: number })?.statusCode;
          if (statusCode === 410 || statusCode === 404) {
            toRemove.push(sub.endpoint);
          } else {
            const errMessage = err instanceof Error ? err.message : String(err);
            Logger.warn(
              `[Push] Failed to send to ${sub.endpoint}: ${errMessage}`,
            );
          }
        }
      }),
    );

    if (toRemove.length) {
      await Promise.allSettled(
        toRemove.map((ep) => this.repo.delete({ endpoint: ep })),
      );
    }
  }
}
