import crypto from 'crypto';
import { AppDataSource } from '../../../config/data-source.js';
import { ActivityLog } from '../entities/activity-log.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { getIO } from '../../../config/socket.js';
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

        // Cryptographic log chaining
        const lastLog = await this.repo.findOne({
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

        const entry = this.repo.create({
          ...params,
          metadata: maskedMetadata,
          beforeState: maskedBefore,
          afterState: maskedAfter,
          status: params.status || 'SUCCESS',
          logHash,
        });

        const saved = await this.repo.save(entry);

        try {
          const io = getIO();
          io.to(`org:${params.organizationId}`).emit('activity:new', saved);
        } catch (ioErr) {
          this.logger.debug('Socket emission skipped: io not initialized');
        }
      } catch (err) {
        this.logger.error('Failed to save activity log in background', err);
      }
    });
  }

  async getLogs(organizationId: string, limit = 20) {
    return this.repo.find({
      where: { organizationId },
      relations: {
        user: true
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
