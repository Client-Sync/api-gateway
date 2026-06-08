import { NextFunction, Request, Response } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { ProjectImportService } from '../services/project-import.service.js';

export class ProjectImportController extends BaseController {
  constructor(private readonly service = new ProjectImportService()) {
    super();
  }

  importJira = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const organizationId = req.organizationId as string;
      const userId = req.user!.id;
      const result = await this.service.importFromJira(
        organizationId,
        userId,
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Jira project imported successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  importTrello = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const organizationId = req.organizationId as string;
      const userId = req.user!.id;
      const result = await this.service.importFromTrello(
        organizationId,
        userId,
        req.body,
      );
      return this.sendResponse(
        res,
        result,
        'Trello project imported successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  importCsv = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const organizationId = req.organizationId as string;
      const userId = req.user!.id;
      const { projectName, csvText } = req.body;

      if (!projectName) throw new AppError('projectName is required', 400);
      if (!csvText) throw new AppError('csvText is required', 400);

      const lines = csvText
        .split(/\r?\n/)
        .filter((l: string) => l.trim().length > 0);
      if (lines.length === 0) throw new AppError('CSV is empty', 400);

      const headers = lines[0]
        .split(',')
        .map((h: string) => h.trim().replace(/^["']|["']$/g, ''));
      const rows: Array<Record<string, string>> = [];
      for (let i = 1; i < lines.length; i++) {
        const values = lines[i]
          .split(',')
          .map((v: string) => v.trim().replace(/^["']|["']$/g, ''));
        const row: Record<string, string> = {};
        headers.forEach((header: string, index: number) => {
          row[header] = values[index] || '';
        });
        rows.push(row);
      }

      const result = await this.service.importFromCsv(
        organizationId,
        userId,
        projectName,
        rows,
      );
      return this.sendResponse(res, result, 'CSV tasks imported successfully');
    } catch (err) {
      return next(err);
    }
  };
}
