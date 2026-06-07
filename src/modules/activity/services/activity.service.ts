import crypto from 'crypto';
import { AppDataSource } from '../../../config/data-source.js';
import { ActivityLog } from '../entities/activity-log.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { emitToProject, emitToOrg } from '../../../config/socket.js';
import { env } from '../../../config/env.js';

export interface LogParams {
  organizationId: string;
  userId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: any;
  ipAddress?: string;
  userAgent?: string;
  beforeState?: any;
  afterState?: any;
  status?: 'SUCCESS' | 'FAILURE' | 'WARNING';
}

function maskSensitiveData(obj: any): any {
  if (!obj) return obj;
  if (typeof obj !== 'object') return obj;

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

  const newObj: any = Array.isArray(obj) ? [] : {};

  for (const k in obj) {
    if (Object.prototype.hasOwnProperty.call(obj, k)) {
      const lowerKey = k.toLowerCase();
      if (sensitiveKeys.some((sk) => lowerKey.includes(sk))) {
        newObj[k] = '[MASKED]';
      } else if (typeof obj[k] === 'object' && obj[k] !== null) {
        newObj[k] = maskSensitiveData(obj[k]);
      } else {
        newObj[k] = obj[k];
      }
    }
  }
  return newObj;
}

export class ActivityService extends BaseService {
  private repo = AppDataSource.getRepository(ActivityLog);

  /**
   * Log an activity. This runs asynchronously (non-blocking) and handles
   * sensitive data masking and cryptographic log chaining.
   */
  async log(params: LogParams): Promise<void> {
    // Run asynchronously without awaiting in main thread to optimize performance
    Promise.resolve().then(async () => {
      try {
        const maskedMetadata = params.metadata
          ? maskSensitiveData(params.metadata)
          : undefined;
        const maskedBefore = params.beforeState
          ? maskSensitiveData(params.beforeState)
          : undefined;
        const maskedAfter = params.afterState
          ? maskSensitiveData(params.afterState)
          : undefined;

        // Cryptographic log chaining — use a DB-level advisory lock keyed by
        // orgId to prevent concurrent writes from branching the hash chain.
        let saved: ActivityLog;
        await AppDataSource.transaction(async (em) => {
          // PostgreSQL advisory lock: ensures only one writer computes the chain
          // for this org at a time. The lock is released at end of transaction.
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
          });

          saved = await em.save(entry);
        });

        // Route to the narrowest applicable room to minimise fan-out.
        // Project-scoped resource types go to the project room (only users
        // who are viewing that project receive the event).
        // Org-scoped types (billing, members, roles, auth) go to the org room.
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

        // Always send a lightweight stats-dirty signal to the org room so the
        // dashboard can debounce-refresh its aggregated counters.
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

  /**
   * Cryptographic integrity audit verification tool.
   * Walks through logs sequentially to check for tampering.
   */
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
