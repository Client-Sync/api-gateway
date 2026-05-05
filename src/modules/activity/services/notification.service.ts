import { AppDataSource } from '../../../config/data-source.js';
import {
  Notification,
  NotificationType,
} from '../entities/notification.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { getIO } from '../../../config/socket.js';

export interface CreateNotificationParams {
  userId: string;
  organizationId: string;
  type: NotificationType;
  message: string;
  data?: any;
}

export class NotificationService extends BaseService {
  private repo = AppDataSource.getRepository(Notification);

  async create(params: CreateNotificationParams) {
    try {
      const notification = this.repo.create(params);
      const saved = await this.repo.save(notification);

      // Emit real-time notification to the user
      try {
        const io = getIO();
        io.to(`user:${params.userId}`).emit('notification:new', saved);
      } catch (ioErr) {
        this.logger.debug('Socket emission skipped: io not initialized');
      }

      return saved;
    } catch (err) {
      this.logger.error('Failed to create notification', err);
      throw err;
    }
  }

  async listByUser(userId: string, organizationId: string, limit = 50) {
    return this.repo.find({
      where: { userId, organizationId },
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async listAllByUser(userId: string, limit = 50) {
    const notifications = await this.repo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: limit,
    });

    const unreadCount = await this.repo.count({
      where: { userId, isRead: false },
    });

    return { notifications, unreadCount };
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
}
