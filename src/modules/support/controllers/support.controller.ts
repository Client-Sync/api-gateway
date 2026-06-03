import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { SupportService } from '../services/support.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { s3Client } from '../../../config/s3.js';
import { env } from '../../../config/env.js';
import { PutObjectCommand } from '@aws-sdk/client-s3';

export class SupportController extends BaseController {
  constructor(private readonly service = new SupportService()) {
    super();
  }

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const data = {
        ...req.body,
        userId: req.user!.id,
        organizationId: req.organizationId,
      };
      const result = await this.service.createTicket(data);
      return this.sendResponse(
        res,
        result,
        'Support ticket created successfully',
        201,
      );
    } catch (err) {
      next(err);
    }
  };

  listMyTickets = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listOrganizationTickets(
        (req.organizationId as string),
      );
      return this.sendResponse(res, result, 'Tickets fetched successfully');
    } catch (err) {
      next(err);
    }
  };

  adminList = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const page = parseInt(req.query.page as string) || 0;
      const limit = parseInt(req.query.limit as string) || 20;
      const result = await this.service.adminListAllTickets(page, limit);
      return this.sendResponse(
        res,
        result,
        'Global tickets fetched successfully',
      );
    } catch (err) {
      next(err);
    }
  };

  resolve = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;
      const { adminResponse } = req.body;
      const result = await this.service.resolveTicket(
        id as string,
        req.organizationId as string,
        adminResponse,
      );
      return this.sendResponse(res, result, 'Ticket resolved successfully');
    } catch (err) {
      next(err);
    }
  };

  uploadAttachments = async (
    req: Request,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const files = req.files as Express.Multer.File[];
      if (!files || files.length === 0) {
        throw new AppError('No files uploaded', 400);
      }

      const urls: string[] = [];

      for (const file of files) {
        const fileExtension = file.originalname.split('.').pop();
        const fileName = `${Date.now()}-${Math.round(Math.random() * 1e9)}.${fileExtension}`;
        const filePath = `support/${req.organizationId}/${fileName}`;

        const command = new PutObjectCommand({
          Bucket: env.supabase.bucket,
          Key: filePath,
          Body: file.buffer,
          ContentType: file.mimetype,
        });

        await s3Client.send(command);

        const publicUrl = `${env.supabase.url}/storage/v1/object/public/${env.supabase.bucket}/${filePath}`;
        urls.push(publicUrl);
      }

      return this.sendResponse(
        res,
        { urls },
        'Attachments uploaded successfully',
        201,
      );
    } catch (err) {
      next(err);
    }
  };
}
