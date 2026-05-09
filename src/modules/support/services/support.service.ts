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
      const count = await this.ticketRepo.count();
      const ticketId = `#SUP-${1000 + count + 1}`;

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

  async adminListAllTickets() {
    return this.safeExecute(async () => {
      return this.ticketRepo.find({
        relations: ['user', 'organization'],
        order: { priority: 'DESC', createdAt: 'DESC' },
      });
    }, 'SupportService.adminListAllTickets');
  }

  async resolveTicket(id: string, adminResponse: string) {
    return this.safeExecute(async () => {
      const ticket = await this.ticketRepo.findOneBy({ id });
      if (!ticket) throw new Error('Ticket not found');

      ticket.adminResponse = adminResponse;
      ticket.status = TicketStatus.RESOLVED;

      return this.ticketRepo.save(ticket);
    }, 'SupportService.resolveTicket');
  }
}
