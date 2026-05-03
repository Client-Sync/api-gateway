import { AppDataSource } from '../../../config/data-source.js';
import { Project } from '../../project/entities/project.entity.js';
import { OrganizationMember } from '../../organization/entities/organization-member.entity.js';
import { ActivityLog } from '../../activity/entities/activity-log.entity.js';
import { BaseService } from '../../../common/base/base.service.js';

export class AnalyticsService extends BaseService {
  private projectRepo = AppDataSource.getRepository(Project);
  private memberRepo = AppDataSource.getRepository(OrganizationMember);
  private logRepo = AppDataSource.getRepository(ActivityLog);

  async getDashboardStats(organizationId: string) {
    const [projectCount, memberCount, activityCount] = await Promise.all([
      this.projectRepo.count({ where: { organizationId } }),
      this.memberRepo.count({ where: { organizationId } }),
      this.logRepo.count({ where: { organizationId } }),
    ]);

    const projects = await this.projectRepo.find({ where: { organizationId } });
    const statusBreakdown = projects.reduce((acc: any, p) => {
      acc[p.status] = (acc[p.status] || 0) + 1;
      return acc;
    }, {});

    return {
      projectCount,
      memberCount,
      activityCount,
      statusBreakdown,
    };
  }
}
