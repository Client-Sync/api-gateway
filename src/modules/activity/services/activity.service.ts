import crypto from 'crypto';
import { BaseService } from '../../../common/base/base.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import { env } from '../../../config/env.js';
import { emitToOrg, emitToProject } from '../../../config/socket.js';
import { ActivityLog } from '../entities/activity-log.entity.js';

export interface LogParams {
  organizationId: string;
  userId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  beforeState?: unknown;
  afterState?: unknown;
  status?: 'SUCCESS' | 'FAILURE' | 'WARNING';
}

function maskSensitiveData(
  obj: Record<string, unknown>,
): Record<string, unknown> {
  if (!obj || typeof obj !== 'object') return obj as Record<string, unknown>;

  const sensitiveKeys = [
    'password',
    'token',
    'secret',
    'key',
    'authorization',
    'accesstoken',
    'refreshtoken',
    'card',
    'cvc',
    'stripe',
  ];

  if (Array.isArray(obj)) {
    return (obj as unknown[]).map((item) =>
      typeof item === 'object' && item !== null
        ? maskSensitiveData(item as Record<string, unknown>)
        : item,
    ) as unknown as Record<string, unknown>;
  }

  const newObj: Record<string, unknown> = {};

  for (const k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      const lowerKey = k.toLowerCase();
      if (sensitiveKeys.some((sk) => lowerKey.includes(sk))) {
        newObj[k] = '[MASKED]';
      } else if (typeof obj[k] === 'object' && obj[k] !== null) {
        newObj[k] = maskSensitiveData(obj[k] as Record<string, unknown>);
      } else {
        newObj[k] = obj[k];
      }
    }
  }
  return newObj;
}

export class ActivityService extends BaseService {
  private repo = AppDataSource.getRepository(ActivityLog);

  async log(params: LogParams): Promise<void> {
    Promise.resolve().then(async () => {
      try {
        const maskedMetadata = params.metadata
          ? maskSensitiveData(params.metadata)
          : undefined;
        const maskedBefore = params.beforeState
          ? maskSensitiveData(params.beforeState as Record<string, unknown>)
          : undefined;
        const maskedAfter = params.afterState
          ? maskSensitiveData(params.afterState as Record<string, unknown>)
          : undefined;

        let saved: ActivityLog;
        await AppDataSource.transaction(async (em) => {
          const lockKey = Buffer.from(
            params.organizationId.replace(/-/g, '').slice(0, 16),
            'hex',
          ).readBigInt64BE();
          await em.query(`SELECT pg_advisory_xact_lock($1)`, [
            lockKey.toString(),
          ]);

          const lastLog = await em.findOne(ActivityLog, {
            where: { organizationId: params.organizationId },
            order: { createdAt: 'DESC' },
          });

          const prevHash =
            lastLog?.logHash ||
            '0000000000000000000000000000000000000000000000000000000000000000';

          const hashPayload = [
            params.action,
            params.resourceType,
            params.resourceId || '',
            params.userId || '',
            params.ipAddress || '',
            params.userAgent || '',
            JSON.stringify(maskedMetadata || ''),
            prevHash,
          ].join('|');

          const logHash = crypto
            .createHmac(
              'sha256',
              env.encryptionSecret || 'default_audit_log_secret_key',
            )
            .update(hashPayload)
            .digest('hex');

          const entry = em.create(ActivityLog, {
            ...params,
            metadata: maskedMetadata,
            beforeState: maskedBefore,
            afterState: maskedAfter,
            status: params.status || 'SUCCESS',
            logHash,
          } as any);

          saved = await em.save(entry);
        });

        const projectScopedTypes = new Set([
          'TASK',
          'COMMENT',
          'SPRINT',
          'MEETING',
          'FILE',
          'LABEL',
          'CHECKLIST',
          'TIME_ENTRY',
          'CUSTOM_FIELD',
          'AUTOMATION',
        ]);

        const projectId = params.metadata?.projectId as string | undefined;

        if (projectId && projectScopedTypes.has(params.resourceType)) {
          emitToProject(projectId, 'activity:new', saved!);
        } else {
          emitToOrg(params.organizationId, 'activity:new', saved!);
        }

        emitToOrg(params.organizationId, 'org:stats_dirty', null);
      } catch (err) {
        this.logger.error('Failed to save activity log in background', err);
      }
    });
  }

  async getLogs(organizationId: string, limit = 20) {
    return this.repo.find({
      where: { organizationId },
      relations: {
        user: true,
      } as any,
      order: { createdAt: 'DESC' },
      take: limit,
    });
  }

  async getAuditLogs(
    organizationId: string,
    options: {
      page?: number;
      limit?: number;
      action?: string;
      resourceType?: string;
      userId?: string;
      search?: string;
      ipAddress?: string;
      startDate?: Date;
      endDate?: Date;
    } = {},
  ) {
    const {
      page = 1,
      limit = 50,
      action,
      resourceType,
      userId,
      search,
      ipAddress,
      startDate,
      endDate,
    } = options;
    const skip = (page - 1) * limit;

    const qb = this.repo
      .createQueryBuilder('log')
      .leftJoinAndSelect('log.user', 'user')
      .where('log.organizationId = :organizationId', { organizationId })
      .orderBy('log.createdAt', 'DESC')
      .skip(skip)
      .take(limit);

    if (action) {
      qb.andWhere('log.action = :action', { action });
    }
    if (resourceType) {
      qb.andWhere('log.resourceType = :resourceType', { resourceType });
    }
    if (userId) {
      qb.andWhere('log.userId = :userId', { userId });
    }
    if (ipAddress) {
      qb.andWhere('log.ipAddress = :ipAddress', { ipAddress });
    }
    if (search) {
      qb.andWhere(
        '(log.action ILIKE :search OR log.resourceType ILIKE :search OR log.metadata::text ILIKE :search)',
        { search: `%${search}%` },
      );
    }
    if (startDate) {
      qb.andWhere('log.createdAt >= :startDate', { startDate });
    }
    if (endDate) {
      qb.andWhere('log.createdAt <= :endDate', { endDate });
    }

    const [data, total] = await qb.getManyAndCount();
    return { data, total, page, limit, totalPages: Math.ceil(total / limit) };
  }

  async getLatestActivityByProjectIds(projectIds: string[]) {
    if (projectIds.length === 0) return [];

    return this.repo
      .createQueryBuilder('log')
      .select('log.resourceId', 'projectId')
      .addSelect('MAX(log.createdAt)', 'lastActivity')
      .where('log.resourceId IN (:...projectIds)', { projectIds })
      .andWhere('log.resourceType = :type', { type: 'PROJECT' })
      .groupBy('log.resourceId')
      .getRawMany();
  }

  async verifyIntegrity(
    organizationId: string,
  ): Promise<{ isValid: boolean; tamperedLogIds: string[] }> {
    const logs = await this.repo.find({
      where: { organizationId },
      order: { createdAt: 'ASC' },
    });

    let prevHash =
      '0000000000000000000000000000000000000000000000000000000000000000';
    const tamperedLogIds: string[] = [];

    for (const log of logs) {
      const hashPayload = [
        log.action,
        log.resourceType,
        log.resourceId || '',
        log.userId || '',
        log.ipAddress || '',
        log.userAgent || '',
        JSON.stringify(log.metadata || ''),
        prevHash,
      ].join('|');

      const expectedHash = crypto
        .createHmac(
          'sha256',
          env.encryptionSecret || 'default_audit_log_secret_key',
        )
        .update(hashPayload)
        .digest('hex');

      if (log.logHash !== expectedHash) {
        tamperedLogIds.push(log.id);
      }
      prevHash = log.logHash || expectedHash;
    }

    return {
      isValid: tamperedLogIds.length === 0,
      tamperedLogIds,
    };
  }
}
