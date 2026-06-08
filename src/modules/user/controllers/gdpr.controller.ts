import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { DataExportService } from '../services/data-export.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import { User } from '../entities/user.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import bcrypt from 'bcrypt';

export class GDPRController extends BaseController {
  constructor(private readonly service = new DataExportService()) {
    super();
  }

  exportData = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const data = await this.service.exportUserData(userId);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename=user-data-export-${userId}.json`,
      );
      return res.json(data);
    } catch (err) {
      return next(err);
    }
  };

  deleteData = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const userId = req.user!.id;
      const { password } = req.body;

      if (!password) {
        throw new AppError('Password is required for re-authentication', 400);
      }

      const userRepo = AppDataSource.getRepository(User);
      const user = await userRepo.findOne({ where: { id: userId } });
      if (!user) {
        throw new AppError('User not found', 404);
      }

      const passwordMatch = await bcrypt.compare(password, user.password);
      if (!passwordMatch) {
        throw new AppError('Invalid password. Re-authentication failed.', 401);
      }

      const result = await this.service.deleteUserData(userId);
      return this.sendResponse(
        res,
        result,
        'User data successfully anonymized/erased',
      );
    } catch (err) {
      return next(err);
    }
  };
}
