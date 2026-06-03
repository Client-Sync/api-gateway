import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { NotificationService } from '../services/notification.service.js';

export class NotificationController extends BaseController {
  constructor(private readonly service = new NotificationService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByUser(
        req.user!.id,
        (req.organizationId as string),
      );
      const unreadCount = await this.service.getUnreadCount(
        req.user!.id,
        (req.organizationId as string),
      );

      return this.sendResponse(
        res,
        { notifications: result, unreadCount },
        'Notifications retrieved',
      );
    } catch (err) {
      return next(err);
    }
  };

  listAll = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listAllByUser(req.user!.id);
      return this.sendResponse(res, result, 'All notifications retrieved');
    } catch (err) {
      return next(err);
    }
  };

  markRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.markAsRead(req.params.id as string, req.user!.id);
      return this.sendResponse(res, result, 'Notification marked as read');
    } catch (err) {
      return next(err);
    }
  };

  markAllRead = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.markAllAsRead(req.user!.id, (req.organizationId as string));
      return this.sendResponse(res, null, 'All notifications marked as read');
    } catch (err) {
      return next(err);
    }
  };
}
