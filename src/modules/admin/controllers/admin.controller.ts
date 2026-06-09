import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { AdminService } from '../services/admin.service.js';
import { ActivityService } from '../../activity/services/activity.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import { SupportTicket } from '../../support/entities/support-ticket.entity.js';

export class AdminController extends BaseController {
  private activityService = new ActivityService();

  constructor(private readonly service = new AdminService()) {
    super();
  }

  getStats = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getGlobalStats();
      return this.sendResponse(
        res,
        result,
        'Global stats fetched successfully',
      );
    } catch (err) {
      next(err);
    }
  };

  getHealth = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getSystemHealth();
      return this.sendResponse(
        res,
        result,
        'System health fetched successfully',
      );
    } catch (err) {
      next(err);
    }
  };

  listOrganizations = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const result = await this.service.getAllOrganizations();
      return this.sendResponse(
        res,
        result,
        'All organizations fetched successfully',
      );
    } catch (err) {
      next(err);
    }
  };

  listTickets = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getSupportTickets();
      return this.sendResponse(res, result, 'All tickets fetched successfully');
    } catch (err) {
      next(err);
    }
  };

  resolveTicket = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { adminResponse } = req.body;

      const ticketRepo = AppDataSource.getRepository(SupportTicket);
      const ticket = await ticketRepo.findOneBy({ id: id as string });

      const result = await this.service.resolveTicket(
        id as string,
        adminResponse,
      );

      if (ticket) {
        const clientIp =
          (req.headers['x-forwarded-for'] as string) ||
          req.ip ||
          req.socket.remoteAddress;
        const userAgent = req.headers['user-agent'];

        await this.activityService.log({
          organizationId: ticket.organizationId,
          userId: req.user?.id,
          action: 'ADMIN_RESOLVED_TICKET',
          resourceType: 'SUPPORT',
          resourceId: ticket.id,
          ipAddress: typeof clientIp === 'string' ? clientIp : undefined,
          userAgent,
          metadata: {
            ticketId: ticket.ticketId,
            subject: ticket.subject,
            adminResponse,
          },
        });
      }

      return this.sendResponse(res, result, 'Ticket resolved successfully');
    } catch (err) {
      next(err);
    }
  };
}
