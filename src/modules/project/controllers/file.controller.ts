import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { FileService } from '../services/file.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { s3Client } from '../../../config/s3.js';
import { env } from '../../../config/env.js';
import { PutObjectCommand } from '@aws-sdk/client-s3';

export class FileController extends BaseController {
  constructor(private readonly service = new FileService()) {
    super();
  }

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listByProject(
        req.params.projectId as string,
        req.organizationId as string,
        req.query.taskId as string,
      );
      return this.sendResponse(res, result, 'Files retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  listPublic = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.listPublicByProject(
        req.params.projectId as string,
        req.params.slug as string,
      );
      return this.sendResponse(res, result, 'Files retrieved successfully');
    } catch (err) {
      return next(err);
    }
  };

  upload = async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) {
        throw new AppError('No file uploaded', 400);
      }

      const fileExtension = req.file.originalname.split('.').pop();
      const fileName = `${Date.now()}-${Math.round(Math.random() * 1e9)}.${fileExtension}`;
      const filePath = `${req.params.projectId as string}/${fileName}`;

      const command = new PutObjectCommand({
        Bucket: env.supabase.bucket,
        Key: filePath,
        Body: req.file.buffer,
        ContentType: req.file.mimetype,
      });

      await s3Client.send(command);

      const publicUrl = `${env.supabase.url}/storage/v1/object/public/${env.supabase.bucket}/${filePath}`;

      const result = await this.service.saveFile({
        name: req.file.originalname,
        url: publicUrl,
        mimeType: req.file.mimetype,
        size: req.file.size,
        projectId: req.params.projectId as string,
        organizationId: req.organizationId as string,
        uploadedBy: req.user!.id,
        taskId: req.body.taskId || req.query.taskId,
      });

      return this.sendResponse(res, result, 'File uploaded successfully', 201);
    } catch (err) {
      return next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.service.deleteFile(
        req.params.id as string,
        req.organizationId as string,
      );
      return this.sendResponse(res, null, 'File deleted successfully');
    } catch (err) {
      return next(err);
    }
  };
}
