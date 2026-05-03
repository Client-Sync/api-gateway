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

      // Emit real-time update to the organization room
      try {
        const io = getIO();
        io.to(`org:${params.organizationId}`).emit('activity:new', saved);
      } catch (ioErr) {
        // Socket might not be initialized in some contexts (e.g. CLI/Migration)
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
}
