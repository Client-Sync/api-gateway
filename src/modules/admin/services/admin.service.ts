import { AppDataSource } from '../../../config/data-source.js';
import { User } from '../../user/entities/user.entity.js';
import { Organization } from '../../organization/entities/organization.entity.js';
import { Subscription } from '../../organization/entities/subscription.entity.js';
import { BaseService } from '../../../common/base/base.service.js';

export class AdminService extends BaseService {
  private userRepo = AppDataSource.getRepository(User);
  private orgRepo = AppDataSource.getRepository(Organization);
  private subRepo = AppDataSource.getRepository(Subscription);

  async getGlobalStats() {
    return this.safeExecute(async () => {
      const [userCount, orgCount] = await Promise.all([
        this.userRepo.count(),
        this.orgRepo.count(),
      ]);

      const { SubscriptionStatus } =
        await import('../../organization/entities/subscription.entity.js');
      const activeSubscriptions = await this.subRepo.find({
        where: { status: SubscriptionStatus.ACTIVE },
      });

      const mrr = activeSubscriptions.reduce((acc, sub) => {
        const planPrices: Record<string, number> = {
          FREE: 0,
          BASIC: 49,
          PRO: 99,
          ENTERPRISE: 499,
        };
        return acc + (planPrices[sub.plan] || 0);
      }, 0);

      const planDistribution = activeSubscriptions.reduce(
        (acc, sub) => {
          acc[sub.plan] = (acc[sub.plan] || 0) + 1;
          return acc;
        },
        {} as Record<string, number>,
      );

      return {
        totalUsers: userCount,
        totalOrganizations: orgCount,
        totalMRR: mrr,
        planDistribution,
        activeSubscriptions: activeSubscriptions.length,
      };
    }, 'AdminService.getGlobalStats');
  }

  async getSystemHealth() {
    return this.safeExecute(async () => {
      const dbStatus = await AppDataSource.query('SELECT 1')
        .then(() => 'CONNECTED')
        .catch(() => 'DISCONNECTED');

      return {
        status: 'online',
        database: dbStatus,
        uptime: process.uptime(),
        memoryUsage: process.memoryUsage(),
        timestamp: new Date(),
      };
    }, 'AdminService.getSystemHealth');
  }

  async getAllOrganizations() {
    return this.safeExecute(async () => {
      return this.orgRepo.find({
        relations: ['subscription'],
        order: { createdAt: 'DESC' },
      });
    }, 'AdminService.getAllOrganizations');
  }
}
