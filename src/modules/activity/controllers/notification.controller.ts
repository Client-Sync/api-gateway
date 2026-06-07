import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { NotificationService } from '../services/notification.service.js';

export class NotificationController extends BaseController {
  constructor(private readonly service = new NotificationService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { cursor, limit } = req.query;
      const result = await this.service.listByUser(
        req.user!.id,
        req.organizationId as string,
        {
          cursor: cursor as string | undefined,
          limit: limit ? parseInt(limit as string) : undefined,
        },
      );
      const unreadCount = await this.service.getUnreadCount(
        req.user!.id,
        req.organizationId as string,
      );
      return this.sendResponse(
        res,
        { ...result, unreadCount },
        'Notifications retrieved',
      );
    } catch (err) {
      return next(err);
    }
  };

  listAll = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { cursor, limit } = req.query;
      const result = await this.service.listAllByUser(req.user!.id, {
        cursor: cursor as string | undefined,
        limit: limit ? parseInt(limit as string) : undefined,
      });
      return this.sendResponse(res, result, 'All notifications retrieved');
    } catch (err) {
      return next(err);
    }
  };

  markRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.markAsRead(
        req.params.id as string,
        req.user!.id,
      );
      return this.sendResponse(res, result, 'Notification marked as read');
    } catch (err) {
      return next(err);
    }
  };

  markAllRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.markAllAsRead(
        req.user!.id,
        req.organizationId as string,
      );
      return this.sendResponse(res, null, 'All notifications marked as read');
    } catch (err) {
      return next(err);
    }
  };

  getPreferences = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getPreferences(req.user!.id);
      return this.sendResponse(
        res,
        result,
        'Notification preferences retrieved',
      );
    } catch (err) {
      return next(err);
    }
  };

  setPreference = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { type } = req.params;
      const { inApp, email, push } = req.body;
      const { NotificationType } =
        await import('../entities/notification.entity.js');

      if (!Object.values(NotificationType).includes(type as any)) {
        return next(new Error(`Invalid notification type: ${type}`));
      }

      const result = await this.service.setPreference(
        req.user!.id,
        type as any,
        { inApp, email, push },
      );
      return this.sendResponse(res, result, 'Preference saved');
    } catch (err) {
      return next(err);
    }
  };
}
