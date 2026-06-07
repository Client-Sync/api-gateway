import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../common/base/base.controller.js';
import { WebhookService } from './webhook.service.js';

export class WebhookController extends BaseController {
  private webhookService = new WebhookService();

  create = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const orgId = (req.params.orgId ?? req.params.id) as string;
      const webhook = await this.webhookService.createWebhook(orgId, req.body);
      this.sendResponse(res, webhook, 'Webhook created successfully', 201);
    } catch (err) {
      next(err);
    }
  };

  list = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const orgId = (req.params.orgId ?? req.params.id) as string;
      const webhooks = await this.webhookService.getWebhooks(orgId);
      this.sendResponse(res, webhooks, 'Webhooks retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  getOne = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const orgId = (req.params.orgId ?? req.params.id) as string;
      const webhookId = req.params.webhookId as string;
      const webhook = await this.webhookService.getWebhook(orgId, webhookId);
      this.sendResponse(res, webhook, 'Webhook retrieved successfully');
    } catch (err) {
      next(err);
    }
  };

  update = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const orgId = (req.params.orgId ?? req.params.id) as string;
      const webhookId = req.params.webhookId as string;
      const webhook = await this.webhookService.updateWebhook(
        orgId,
        webhookId,
        req.body,
      );
      this.sendResponse(res, webhook, 'Webhook updated successfully');
    } catch (err) {
      next(err);
    }
  };

  delete = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const orgId = (req.params.orgId ?? req.params.id) as string;
      const webhookId = req.params.webhookId as string;
      await this.webhookService.deleteWebhook(orgId, webhookId);
      this.sendResponse(res, null, 'Webhook deleted successfully');
    } catch (err) {
      next(err);
    }
  };

  test = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ): Promise<void> => {
    try {
      const orgId = (req.params.orgId ?? req.params.id) as string;
      const webhookId = req.params.webhookId as string;
      const result = await this.webhookService.testWebhook(orgId, webhookId);
      this.sendResponse(res, result, 'Webhook test dispatched');
    } catch (err) {
      next(err);
    }
  };
}
