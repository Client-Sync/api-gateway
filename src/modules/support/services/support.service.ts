import { AppDataSource } from '../../../config/data-source.js';
import {
  SupportTicket,
  TicketStatus,
} from '../entities/support-ticket.entity.js';
import { BaseService } from '../../../common/base/base.service.js';

export class SupportService extends BaseService {
  private ticketRepo = AppDataSource.getRepository(SupportTicket);

  async createTicket(data: Partial<SupportTicket>) {
    return this.safeExecute(async () => {
      // Use a timestamp + random to ensure uniqueness and avoid collisions
      const timestamp = Date.now().toString().slice(-4);
      const random = Math.floor(1000 + Math.random() * 9000);
      const ticketId = `#SUP-${timestamp}-${random}`;

      const ticket = this.ticketRepo.create({
        ...data,
        ticketId,
        status: TicketStatus.PENDING,
      });

      return this.ticketRepo.save(ticket);
    }, 'SupportService.createTicket');
  }

  async listOrganizationTickets(organizationId: string) {
    return this.safeExecute(async () => {
      return this.ticketRepo.find({
        where: { organizationId },
        order: { createdAt: 'DESC' },
      });
    }, 'SupportService.listOrganizationTickets');
  }

  async adminListAllTickets(page = 0, limit = 20) {
    return this.safeExecute(async () => {
      const [tickets, total] = await this.ticketRepo.findAndCount({
        relations: {
          user: true,
          organization: true
        } as any,
        order: { priority: 'DESC', createdAt: 'DESC' },
        skip: page * limit,
        take: limit,
      });
      return { tickets, total, page, limit };
    }, 'SupportService.adminListAllTickets');
  }

  async resolveTicket(
    id: string,
    organizationId: string,
    adminResponse: string,
  ) {
    return this.safeExecute(async () => {
      // CRITICAL: Ensure the ticket belongs to the organization (unless superadmin, handled in controller)
      const ticket = await this.ticketRepo.findOneBy({ id, organizationId });
      if (!ticket) throw new Error('Ticket not found or unauthorized');

      ticket.adminResponse = adminResponse;
      ticket.status = TicketStatus.RESOLVED;

      return this.ticketRepo.save(ticket);
    }, 'SupportService.resolveTicket');
  }
}
