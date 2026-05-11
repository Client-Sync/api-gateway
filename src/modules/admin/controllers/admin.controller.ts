import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { AdminService } from '../services/admin.service.js';

export class AdminController extends BaseController {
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
      const result = await this.service.resolveTicket(id, adminResponse);
      return this.sendResponse(res, result, 'Ticket resolved successfully');
    } catch (err) {
      next(err);
    }
  };
}
