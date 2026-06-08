import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { env } from '../../../config/env.js';
import { PushNotificationService } from '../services/push-notification.service.js';

const pushService = new PushNotificationService();

export class PushSubscriptionController extends BaseController {
  getPublicKey = (_req: Request, res: Response) => {
    if (!env.webPush.vapidPublicKey) {
      return res.status(503).json({
        success: false,
        message: 'Web Push not configured on this server',
      });
    }
    return this.sendResponse(
      res,
      { publicKey: env.webPush.vapidPublicKey },
      'VAPID public key',
    );
  };

  subscribe = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { endpoint, keys } = req.body;
      if (!endpoint || !keys?.p256dh || !keys?.auth) {
        return next(
          new Error('endpoint, keys.p256dh, and keys.auth are required'),
        );
      }
      const userAgent = req.headers['user-agent']?.slice(0, 200);
      const result = await pushService.subscribe(
        req.user!.id,
        { endpoint, keys },
        userAgent,
      );
      return this.sendResponse(res, result, 'Push subscription saved', 201);
    } catch (err) {
      return next(err);
    }
  };

  unsubscribe = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { endpoint } = req.body;
      if (!endpoint) return next(new Error('endpoint is required'));
      await pushService.unsubscribe(req.user!.id, endpoint);
      return this.sendResponse(res, null, 'Push subscription removed');
    } catch (err) {
      return next(err);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const subs = await pushService.listByUser(req.user!.id);

      return this.sendResponse(
        res,
        subs.map((s) => ({
          id: s.id,
          endpoint: s.endpoint,
          userAgent: s.userAgent,
          createdAt: s.createdAt,
        })),
        'Push subscriptions',
      );
    } catch (err) {
      return next(err);
    }
  };
}
