import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { InvoiceService } from '../services/invoice.service.js';
import { InvoiceStatus } from '../entities/invoice.entity.js';

export class InvoiceController extends BaseController {
  constructor(private readonly service = new InvoiceService()) {
    super();
  }

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.createInvoice({
        projectId: req.params.projectId,
        organizationId: req.organizationId!,
        taskIds: req.body.taskIds,
        customLineItems: req.body.customLineItems,
        dueDate: req.body.dueDate ? new Date(req.body.dueDate) : undefined,
        clientNotes: req.body.clientNotes,
      });
      return this.sendResponse(res, result, 'Invoice created', 201);
    } catch (err) {
      return next(err);
    }
  };

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByProject(
        req.params.projectId,
        req.organizationId!,
      );
      return this.sendResponse(res, result, 'Invoices fetched');
    } catch (err) {
      return next(err);
    }
  };

  listPublic = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listPublic(
        req.params.slug,
        req.params.projectId,
      );
      return this.sendResponse(res, result, 'Public invoices fetched');
    } catch (err) {
      return next(err);
    }
  };

  getById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.getById(
        req.params.invoiceId,
        req.organizationId!,
      );
      return this.sendResponse(res, result, 'Invoice fetched');
    } catch (err) {
      return next(err);
    }
  };

  updateStatus = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateStatus(
        req.params.invoiceId,
        req.organizationId!,
        req.body.status as InvoiceStatus,
      );
      return this.sendResponse(res, result, 'Invoice status updated');
    } catch (err) {
      return next(err);
    }
  };
}
