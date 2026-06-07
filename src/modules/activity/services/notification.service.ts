import {
  AppDataSource,
  AppDataSource as DS,
} from '../../../config/data-source.js';
import { IsNull, LessThan } from 'typeorm';
import {
  Notification,
  NotificationType,
} from '../entities/notification.entity.js';
import { NotificationPreference } from '../entities/notification-preference.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { emitToUser } from '../../../config/socket.js';
import { PushNotificationService } from './push-notification.service.js';
import { emailQueue } from '../../../config/queue.js';

export interface CreateNotificationParams {
  userId: string;
  organizationId: string;
  type: NotificationType;
  message: string;
  data?: any;
  actionUrl?: string;
  /** TTL in seconds. Default: 30 days. */
  ttlSeconds?: number;
}

const DEFAULT_TTL_SECONDS = 30 * 24 * 60 * 60; // 30 days

const pushService = new PushNotificationService();

export class NotificationService extends BaseService {
  private repo = DS.getRepository(Notification);
  private prefRepo = DS.getRepository(NotificationPreference);

  async create(params: CreateNotificationParams) {
    try {
      const expiresAt = new Date(
        Date.now() + (params.ttlSeconds ?? DEFAULT_TTL_SECONDS) * 1000,
      );

      // Check user's in-app preference — default to true if no preference row exists
      const pref = await this.prefRepo.findOne({
        where: { userId: params.userId, type: params.type },
      });

      const shouldSendInApp = pref ? pref.inApp : true;
      const shouldSendEmail = pref ? pref.email : true;

      let saved: Notification | null = null;

      if (shouldSendInApp) {
        const notification = this.repo.create({ ...params, expiresAt });
        saved = await this.repo.save(notification);

        // Emit real-time to personal room; check if user is online first
        try {
          const { getIO } = await import('../../../config/socket.js');
          const io = getIO();
          const room = `user:${params.userId}`;
          const sockets = await io.in(room).fetchSockets();

          emitToUser(params.userId, 'notification:new', saved);

          // If user is offline, send Web Push immediately (if subscribed)
          if (sockets.length === 0) {
            pushService
              .sendToUser(params.userId, {
                title: 'ClientSync',
                body: params.message,
                url: params.actionUrl,
              })
              .catch(() => {});
          }

          // Also queue email fallback after 60s for offline users
          if (sockets.length === 0 && shouldSendEmail) {
            await emailQueue.add(
              'notification-fallback',
              {
                notificationId: saved.id,
                userId: params.userId,
                type: params.type,
                message: params.message,
                actionUrl: params.actionUrl,
              },
              {
                delay: 60_000, // 60 seconds — gives user time to come online
                attempts: 3,
                backoff: { type: 'exponential', delay: 5000 },
                jobId: `notif-fallback-${saved.id}`, // dedup
              },
            );
          }
        } catch (ioErr) {
          this.logger.debug('Socket emission skipped: io not initialized');
        }
      }

      return saved;
    } catch (err) {
      this.logger.error('Failed to create notification', err);
      throw err;
    }
  }

  async listByUser(
    userId: string,
    organizationId: string,
    opts: { limit?: number; cursor?: string } = {},
  ) {
    const limit = Math.min(opts.limit ?? 25, 100);
    const qb = this.repo
      .createQueryBuilder('n')
      .where('n.userId = :userId', { userId })
      .andWhere('n.organizationId = :organizationId', { organizationId })
      .andWhere('n.deletedAt IS NULL')
      .orderBy('n.createdAt', 'DESC')
      .take(limit + 1); // +1 to detect next page

    if (opts.cursor) {
      qb.andWhere('n.createdAt < :cursor', { cursor: new Date(opts.cursor) });
    }

    const rows = await qb.getMany();
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore
      ? items[items.length - 1]?.createdAt?.toISOString()
      : null;

    return { items, nextCursor };
  }

  async listAllByUser(
    userId: string,
    opts: { limit?: number; cursor?: string } = {},
  ) {
    const limit = Math.min(opts.limit ?? 25, 100);
    const qb = this.repo
      .createQueryBuilder('n')
      .where('n.userId = :userId', { userId })
      .andWhere('n.deletedAt IS NULL')
      .orderBy('n.createdAt', 'DESC')
      .take(limit + 1);

    if (opts.cursor) {
      qb.andWhere('n.createdAt < :cursor', { cursor: new Date(opts.cursor) });
    }

    const rows = await qb.getMany();
    const hasMore = rows.length > limit;
    const items = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore
      ? items[items.length - 1]?.createdAt?.toISOString()
      : null;

    const unreadCount = await this.repo.count({
      where: { userId, isRead: false },
    });

    return { items, nextCursor, unreadCount };
  }

  async markAsRead(id: string, userId: string) {
    await this.repo.update({ id, userId }, { isRead: true });
    return this.repo.findOneBy({ id });
  }

  async markAllAsRead(userId: string, organizationId: string) {
    await this.repo.update(
      { userId, organizationId, isRead: false },
      { isRead: true },
    );
  }

  async getUnreadCount(userId: string, organizationId: string) {
    return this.repo.count({
      where: { userId, organizationId, isRead: false },
    });
  }

  /** Upsert a user's preference for a single notification type */
  async setPreference(
    userId: string,
    type: NotificationType,
    channels: { inApp?: boolean; email?: boolean; push?: boolean },
  ) {
    const existing = await this.prefRepo.findOne({ where: { userId, type } });
    if (existing) {
      await this.prefRepo.update({ id: existing.id }, channels);
      return this.prefRepo.findOneBy({ id: existing.id });
    }
    const pref = this.prefRepo.create({ userId, type, ...channels });
    return this.prefRepo.save(pref);
  }

  async getPreferences(userId: string) {
    return this.prefRepo.find({ where: { userId } });
  }

  /** Cron job: delete expired notifications (run nightly) */
  async purgeExpired() {
    const result = await this.repo.delete({
      expiresAt: LessThan(new Date()),
    });
    this.logger.info(
      `[NotificationService] Purged ${result.affected ?? 0} expired notifications`,
    );
  }
}
