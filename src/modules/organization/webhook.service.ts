import { AppDataSource } from '../../config/data-source.js';
import { AppError } from '../../common/exceptions/app-error.js';
import { BaseService } from '../../common/base/base.service.js';
import { Logger } from '../../common/logger/logger.js';
import { Webhook } from './entities/webhook.entity.js';

export interface CreateWebhookDto {
  name: string;
  url: string;
  secret?: string;
  events: string[];
}

export interface UpdateWebhookDto {
  name?: string;
  url?: string;
  secret?: string;
  events?: string[];
  isActive?: boolean;
}

const ALLOWED_EVENTS = [
  'task.created',
  'task.updated',
  'task.completed',
  'project.created',
  'member.added',
  'sprint.started',
];

export class WebhookService extends BaseService {
  private get repo() {
    return AppDataSource.getRepository(Webhook);
  }

  async createWebhook(orgId: string, dto: CreateWebhookDto): Promise<Webhook> {
    return this.safeExecute(async () => {
      const invalidEvents = dto.events.filter(
        (e) => !ALLOWED_EVENTS.includes(e),
      );
      if (invalidEvents.length > 0) {
        throw new AppError(`Invalid events: ${invalidEvents.join(', ')}`, 400);
      }

      const webhook = this.repo.create({
        organizationId: orgId,
        name: dto.name,
        url: dto.url,
        secret: dto.secret,
        events: dto.events,
        isActive: true,
        failureCount: 0,
      });

      return this.repo.save(webhook);
    }, 'WebhookService.createWebhook');
  }

  async getWebhooks(orgId: string): Promise<Webhook[]> {
    return this.safeExecute(async () => {
      return this.repo.find({
        where: { organizationId: orgId },
        order: { createdAt: 'DESC' },
      });
    }, 'WebhookService.getWebhooks');
  }

  async getWebhook(orgId: string, webhookId: string): Promise<Webhook> {
    return this.safeExecute(async () => {
      const webhook = await this.repo.findOne({
        where: { id: webhookId, organizationId: orgId },
      });

      if (!webhook) {
        throw new AppError('Webhook not found', 404);
      }

      return webhook;
    }, 'WebhookService.getWebhook');
  }

  async updateWebhook(
    orgId: string,
    webhookId: string,
    dto: UpdateWebhookDto,
  ): Promise<Webhook> {
    return this.safeExecute(async () => {
      const webhook = await this.repo.findOne({
        where: { id: webhookId, organizationId: orgId },
      });

      if (!webhook) {
        throw new AppError('Webhook not found', 404);
      }

      if (dto.events !== undefined) {
        const invalidEvents = dto.events.filter(
          (e) => !ALLOWED_EVENTS.includes(e),
        );
        if (invalidEvents.length > 0) {
          throw new AppError(
            `Invalid events: ${invalidEvents.join(', ')}`,
            400,
          );
        }
      }

      Object.assign(webhook, {
        ...(dto.name !== undefined && { name: dto.name }),
        ...(dto.url !== undefined && { url: dto.url }),
        ...(dto.secret !== undefined && { secret: dto.secret }),
        ...(dto.events !== undefined && { events: dto.events }),
        ...(dto.isActive !== undefined && { isActive: dto.isActive }),
      });

      return this.repo.save(webhook);
    }, 'WebhookService.updateWebhook');
  }

  async deleteWebhook(orgId: string, webhookId: string): Promise<void> {
    return this.safeExecute(async () => {
      const webhook = await this.repo.findOne({
        where: { id: webhookId, organizationId: orgId },
      });

      if (!webhook) {
        throw new AppError('Webhook not found', 404);
      }

      await this.repo.remove(webhook);
    }, 'WebhookService.deleteWebhook');
  }

  async testWebhook(
    orgId: string,
    webhookId: string,
  ): Promise<{ success: boolean; statusCode?: number }> {
    return this.safeExecute(async () => {
      const webhook = await this.repo.findOne({
        where: { id: webhookId, organizationId: orgId },
      });

      if (!webhook) {
        throw new AppError('Webhook not found', 404);
      }

      const payload = {
        event: 'test',
        timestamp: new Date().toISOString(),
        orgId,
      };

      try {
        const response = await fetch(webhook.url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            ...(webhook.secret ? { 'X-Webhook-Secret': webhook.secret } : {}),
          },
          body: JSON.stringify(payload),
          signal: AbortSignal.timeout(10000),
        });

        if (!response.ok) {
          await this.repo.update(webhookId, {
            failureCount: webhook.failureCount + 1,
          });
          return { success: false, statusCode: response.status };
        }

        await this.repo.update(webhookId, { lastTriggeredAt: new Date() });
        return { success: true, statusCode: response.status };
      } catch (err) {
        await this.repo.update(webhookId, {
          failureCount: webhook.failureCount + 1,
        });
        throw new AppError('Failed to reach webhook URL', 502);
      }
    }, 'WebhookService.testWebhook');
  }

  async dispatchWebhook(
    orgId: string,
    event: string,
    payload: object,
  ): Promise<void> {
    const webhooks = await this.repo.find({
      where: { organizationId: orgId, isActive: true },
    });

    const matching = webhooks.filter((w) => w.events.includes(event));

    const body = JSON.stringify({
      event,
      timestamp: new Date().toISOString(),
      orgId,
      payload,
    });

    for (const webhook of matching) {
      fetch(webhook.url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(webhook.secret ? { 'X-Webhook-Secret': webhook.secret } : {}),
        },
        body,
        signal: AbortSignal.timeout(10000),
      })
        .then(async (response) => {
          if (response.ok) {
            await this.repo.update(webhook.id, { lastTriggeredAt: new Date() });
          } else {
            await this.repo.update(webhook.id, {
              failureCount: webhook.failureCount + 1,
            });
            Logger.warn(
              `Webhook ${webhook.id} returned non-OK status: ${response.status}`,
            );
          }
        })
        .catch(async (err) => {
          await this.repo.update(webhook.id, {
            failureCount: webhook.failureCount + 1,
          });
          Logger.error(
            `Webhook ${webhook.id} dispatch failed: ${(err as Error).message}`,
          );
        });
    }
  }
}
