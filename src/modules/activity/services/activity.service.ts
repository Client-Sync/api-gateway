import { AppDataSource } from '../../../config/data-source.js';
import { ActivityLog } from '../entities/activity-log.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { getIO } from '../../../config/socket.js';

export interface LogParams {
  organizationId: string;
  userId?: string;
  action: string;
  resourceType: string;
  resourceId?: string;
  metadata?: any;
}

export class ActivityService extends BaseService {
  private repo = AppDataSource.getRepository(ActivityLog);

  async log(params: LogParams) {
    try {
      const entry = this.repo.create(params);
      const saved = await this.repo.save(entry);

      try {
        const io = getIO();
        io.to(`org:${params.organizationId}`).emit('activity:new', saved);
      } catch (ioErr) {
        this.logger.debug('Socket emission skipped: io not initialized');
      }
    } catch (err) {
      this.logger.error('Failed to save activity log', err);
    }
  }

  async getLogs(organizationId: string, limit = 20) {
    return this.repo.find({
      where: { organizationId },
      relations: ['user'],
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
    } = {},
  ) {
    const { page = 1, limit = 50, action, resourceType } = options;
    const skip = (page - 1) * limit;

    const qb = this.repo
      .createQueryBuilder('log')
      .leftJoinAndSelect('log.user', 'user')
      .where('log.organizationId = :organizationId', { organizationId })
      .orderBy('log.createdAt', 'DESC')
      .skip(skip)
      .take(limit);

    if (action) qb.andWhere('log.action = :action', { action });
    if (resourceType)
      qb.andWhere('log.resourceType = :resourceType', { resourceType });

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
}
