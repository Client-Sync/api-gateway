import { In } from 'typeorm';
import { AppDataSource } from '../../../config/data-source.js';
import { Invoice, InvoiceStatus } from '../entities/invoice.entity.js';
import { Project } from '../entities/project.entity.js';
import { Task } from '../entities/task.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { randomBytes } from 'crypto';

export class InvoiceService extends BaseService {
  private repo = AppDataSource.getRepository(Invoice);
  private projectRepo = AppDataSource.getRepository(Project);
  private taskRepo = AppDataSource.getRepository(Task);

  async createInvoice(data: {
    projectId: string;
    organizationId: string;
    taskIds?: string[];
    customLineItems?: Array<{
      description: string;
      quantity: number;
      unitPrice?: number;
      price?: number;
    }>;
    dueDate?: Date;
    clientNotes?: string;
  }) {
    return this.safeExecute(async () => {
      const project = await this.projectRepo.findOneBy({
        id: data.projectId,
        organizationId: data.organizationId,
      });
      if (!project) throw new AppError('Project not found', 404);

      const lineItems: Array<{
        taskId?: string;
        description: string;
        quantity: number;
        price: number;
      }> = [];
      let totalAmount = 0;

      if (data.taskIds && data.taskIds.length > 0) {
        const tasks = await this.taskRepo.findBy({ id: In(data.taskIds) });
        for (const task of tasks) {
          if (task.projectId !== data.projectId) continue;

          let amount = 0;
          let description = task.name;
          let quantity = 1;
          let price = 0;

          if (task.isChangeRequest && task.price) {
            price = Number(task.price);
            amount = price;
            description = `[Change Request] ${task.name}`;
          } else if (project.billingType === 'HOURLY') {
            price = Number(project.hourlyRate) || 0;
            quantity = Number(task.loggedHours) || 0;
            amount = quantity * price;
            description = `[Time: ${quantity}h] ${task.name}`;
          } else {
            price = Number(task.price) || 0;
            amount = price;
          }

          if (amount > 0) {
            lineItems.push({
              taskId: task.id,
              description,
              quantity,
              price,
            });
            totalAmount += amount;
          }
        }
      }

      if (data.customLineItems) {
        for (const item of data.customLineItems) {
          const unitPrice = item.unitPrice ?? item.price ?? 0;
          const amount = item.quantity * unitPrice;
          lineItems.push({
            description: item.description,
            quantity: item.quantity,
            price: unitPrice,
          });
          totalAmount += amount;
        }
      }

      const invoiceNumber = `INV-${randomBytes(3).toString('hex').toUpperCase()}`;

      const orgRepo = AppDataSource.getRepository('organizations');
      const org = (await orgRepo.findOne({
        where: { id: data.organizationId },
      })) as any;
      const currency = org?.currency ?? 'USD';

      const invoice = this.repo.create({
        invoiceNumber,
        organizationId: data.organizationId,
        projectId: data.projectId,
        amount: totalAmount,
        currency,
        status: InvoiceStatus.DRAFT,
        lineItems,
        dueDate: data.dueDate,
        clientNotes: data.clientNotes,
      });

      return this.repo.save(invoice);
    }, 'InvoiceService.createInvoice');
  }

  async listByProject(projectId: string, organizationId: string) {
    return this.safeExecute(async () => {
      return this.repo.find({
        where: { projectId, organizationId },
        order: { createdAt: 'DESC' },
      });
    }, 'InvoiceService.listByProject');
  }

  async listPublic(slug: string, projectId: string) {
    return this.safeExecute(async () => {
      const project = await this.projectRepo.findOne({
        where: { id: projectId, organization: { slug } },
      });
      if (!project) throw new AppError('Project not found', 404);

      return this.repo.find({
        where: [
          { projectId, status: InvoiceStatus.SENT },
          { projectId, status: InvoiceStatus.PAID },
        ],
        order: { createdAt: 'DESC' },
      });
    }, 'InvoiceService.listPublic');
  }

  async getById(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      const invoice = await this.repo.findOne({
        where: { id, organizationId },
        relations: {
          project: true,
        } as any,
      });
      if (!invoice) throw new AppError('Invoice not found', 404);
      return invoice;
    }, 'InvoiceService.getById');
  }

  async updateStatus(
    id: string,
    organizationId: string,
    status: InvoiceStatus,
  ) {
    return this.safeExecute(async () => {
      const invoice = await this.repo.findOne({
        where: { id, organizationId },
      });
      if (!invoice) throw new AppError('Invoice not found', 404);

      invoice.status = status;
      if (status === InvoiceStatus.PAID) {
        invoice.paidAt = new Date();
      }

      return this.repo.save(invoice);
    }, 'InvoiceService.updateStatus');
  }

  async voidInvoice(invoiceId: string, orgId: string) {
    return this.safeExecute(async () => {
      const invoice = await this.repo.findOne({
        where: { id: invoiceId, organizationId: orgId },
      });
      if (!invoice) throw new AppError('Invoice not found', 404);
      if (invoice.status === InvoiceStatus.PAID) {
        throw new AppError('Cannot void a paid invoice', 400);
      }
      invoice.status = InvoiceStatus.VOID;
      return this.repo.save(invoice);
    }, 'InvoiceService.voidInvoice');
  }

  async sendInvoice(invoiceId: string, orgId: string) {
    return this.safeExecute(async () => {
      const invoice = await this.repo.findOne({
        where: { id: invoiceId, organizationId: orgId },
      });
      if (!invoice) throw new AppError('Invoice not found', 404);
      invoice.status = InvoiceStatus.SENT;
      return this.repo.save(invoice);
    }, 'InvoiceService.sendInvoice');
  }
}
