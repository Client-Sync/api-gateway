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
          BASIC: 1.99,
          PRO: 1.99, // Regional average for viral pricing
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
        relations: {
          subscription: true
        } as any,
        order: { createdAt: 'DESC' },
      });
    }, 'AdminService.getAllOrganizations');
  }

  async getSupportTickets() {
    return this.safeExecute(async () => {
      const { SupportTicket } =
        await import('../../support/entities/support-ticket.entity.js');
      return AppDataSource.getRepository(SupportTicket).find({
        relations: {
          user: true,
          organization: true
        } as any,
        order: { createdAt: 'DESC' },
      });
    }, 'AdminService.getSupportTickets');
  }

  async resolveTicket(id: string, adminResponse: string) {
    return this.safeExecute(async () => {
      const { SupportTicket, TicketStatus } =
        await import('../../support/entities/support-ticket.entity.js');
      const repo = AppDataSource.getRepository(SupportTicket);
      const ticket = await repo.findOne({ where: { id } });
      if (!ticket) throw new Error('Ticket not found');

      ticket.adminResponse = adminResponse;
      ticket.status = TicketStatus.RESOLVED;
      return repo.save(ticket);
    }, 'AdminService.resolveTicket');
  }
}
