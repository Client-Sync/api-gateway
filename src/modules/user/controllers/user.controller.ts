import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { Logger } from '../../../common/logger/logger.js';
import { UserService } from '../services/user.service.js';
import { UserValidation } from '../validations/user.validation.js';
import { s3Client } from '../../../config/s3.js';
import { env } from '../../../config/env.js';
import { PutObjectCommand } from '@aws-sdk/client-s3';
import { AppError } from '../../../common/exceptions/app-error.js';

export class UserController extends BaseController {
  private readonly service = new UserService();
  private readonly logger = Logger;

  createUser = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('POST /users - createUser called');

      const result = await this.service.createUser(req.body);

      this.logger.info(`User created successfully: ${result?.id}`);

      return this.sendResponse(res, result, 'User created successfully', 201);
    } catch (err) {
      return next(err);
    }
  };

  getUsers = async (req: Request, res: Response, next: NextFunction) => {
    try {
      this.logger.info('GET /users - getUsers called');

      const { page, limit } = UserValidation.pagination.parse(req.query);
      const result = await this.service.getUsers({ page, limit });

      return this.sendResponse(res, result, 'Users fetched successfully', 200);
    } catch (err) {
      return next(err);
    }
  };

  getUserById = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      this.logger.info(`GET /users/${id} - getUserById called`);

      const result = await this.service.getUserById(id as string);

      return this.sendResponse(res, result, 'User fetched successfully', 200);
    } catch (err) {
      return next(err);
    }
  };

  updateUser = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      this.logger.info(`PATCH /users/${id} - updateUser called`);

      const result = await this.service.updateUser(id as string, req.body);

      return this.sendResponse(res, result, 'User updated successfully', 200);
    } catch (err) {
      return next(err);
    }
  };

  deleteUser = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { id } = req.params;

      this.logger.info(`DELETE /users/${id} - deleteUser called`);

      await this.service.deleteUser(id as string);

      return this.sendResponse(res, null, 'User deleted successfully', 200);
    } catch (err) {
      return next(err);
    }
  };

  uploadAvatar = async (req: Request, res: Response, next: NextFunction) => {
    try {
      if (!req.file) throw new AppError('No file uploaded', 400);

      const fileExtension = req.file.originalname.split('.').pop();
      const fileName = `avatars/${req.user!.id}-${Date.now()}.${fileExtension}`;

      const command = new PutObjectCommand({
        Bucket: env.supabase.bucket,
        Key: fileName,
        Body: req.file.buffer,
        ContentType: req.file.mimetype,
      });

      await s3Client.send(command);

      const publicUrl = `${env.supabase.url}/storage/v1/object/public/${env.supabase.bucket}/${fileName}`;
      const result = await this.service.updateAvatar(req.user!.id, publicUrl);

      return this.sendResponse(res, result, 'Avatar uploaded successfully');
    } catch (err) {
      return next(err);
    }
  };

  updateProfile = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.updateProfile(req.user!.id, req.body);
      return this.sendResponse(res, result, 'Profile updated successfully');
    } catch (err) {
      return next(err);
    }
  };
}
