import { AppDataSource } from '../../../config/data-source.js';
import { PushSubscription } from '../entities/push-subscription.entity.js';
import { Logger } from '../../../common/logger/logger.js';
import { env } from '../../../config/env.js';

/**
 * Sends Web Push notifications using VAPID authentication.
 *
 * Requires:
 *   VAPID_PUBLIC_KEY  — base64url ECDH public key
 *   VAPID_PRIVATE_KEY — base64url ECDH private key
 *   VAPID_SUBJECT     — mailto: or https: contact URI
 *
 * Generate a key pair once:
 *   npx web-push generate-vapid-keys
 */
export class PushNotificationService {
  private repo = AppDataSource.getRepository(PushSubscription);
  private webPush: any = null;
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

  /** Save or update a browser push subscription for a user */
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

  /** Remove a subscription (user unsubscribed in browser) */
  async unsubscribe(userId: string, endpoint: string) {
    await this.repo.delete({ userId, endpoint });
  }

  /** Remove all subscriptions for a user (e.g. on logout) */
  async unsubscribeAll(userId: string) {
    await this.repo.delete({ userId });
  }

  /** List a user's push subscriptions */
  async listByUser(userId: string) {
    return this.repo.find({ where: { userId } });
  }

  /**
   * Send a push notification to all subscriptions for a user.
   * Silently removes subscriptions that are no longer valid.
   */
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
          await this.webPush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            payloadJson,
          );
        } catch (err: any) {
          // 410 Gone = subscription expired/revoked by browser
          if (err?.statusCode === 410 || err?.statusCode === 404) {
            toRemove.push(sub.endpoint);
          } else {
            Logger.warn(
              `[Push] Failed to send to ${sub.endpoint}: ${err?.message}`,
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
