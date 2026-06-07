import { Request, Response, NextFunction } from 'express';
import {
  BaseController,
  FORMATTED_RESPONSE,
} from '../../../common/base/base.controller.js';
import { ActivityService } from '../services/activity.service.js';

export class ActivityController extends BaseController {
  constructor(private readonly service = new ActivityService()) {
    super();
  }

  getLogs = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const page = req.query.page ? Number(req.query.page) : 1;
      const limit = req.query.limit ? Number(req.query.limit) : 10;
      const clampedLimit = Math.max(10, Math.min(100, limit));

      const result = await this.service.getAuditLogs(
        req.organizationId as string,
        {
          page,
          limit: clampedLimit,
        },
      );

      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Activity logs retrieved successfully',
        data: {
          data: result.data,
          metadata: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: result.totalPages,
          },
        },
        meta: {
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        },
        [FORMATTED_RESPONSE]: true,
      });
    } catch (err) {
      return next(err);
    }
  };

  getAuditLogs = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { page, limit, action, resourceType, userId, search, ipAddress } =
        req.query;

      // SOC2 requirement: Self-audit log accesses
      const clientIp =
        (req.headers['x-forwarded-for'] as string) ||
        req.ip ||
        req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      await this.service.log({
        organizationId: req.organizationId as string,
        userId: req.user?.id,
        action: 'AUDIT_LOG_READ',
        resourceType: 'SYSTEM',
        ipAddress: typeof clientIp === 'string' ? clientIp : undefined,
        userAgent,
        metadata: {
          filters: {
            page,
            limit,
            action,
            resourceType,
            userId,
            search,
            ipAddress,
          },
        },
      });

      const result = await this.service.getAuditLogs(
        req.organizationId as string,
        {
          page: page ? Number(page) : 1,
          limit: limit ? Number(limit) : 50,
          action: action as string | undefined,
          resourceType: resourceType as string | undefined,
          userId: userId as string | undefined,
          search: search as string | undefined,
          ipAddress: ipAddress as string | undefined,
        },
      );

      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Audit logs retrieved successfully',
        data: {
          data: result.data,
          metadata: {
            total: result.total,
            page: result.page,
            limit: result.limit,
            totalPages: result.totalPages,
          },
        },
        meta: {
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        },
        [FORMATTED_RESPONSE]: true,
      });
    } catch (err) {
      return next(err);
    }
  };

  exportAuditLogs = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const {
        format = 'csv',
        action,
        resourceType,
        userId,
        startDate,
        endDate,
      } = req.query;

      if (!['csv', 'json'].includes(format as string)) {
        return next(new Error('Invalid format. Use csv or json.'));
      }

      // Log the export event itself (compliance requirement)
      const clientIp =
        (req.headers['x-forwarded-for'] as string) ||
        req.ip ||
        req.socket.remoteAddress;
      await this.service.log({
        organizationId: req.organizationId as string,
        userId: req.user?.id,
        action: 'AUDIT_LOG_EXPORT',
        resourceType: 'SYSTEM',
        ipAddress: typeof clientIp === 'string' ? clientIp : undefined,
        userAgent: req.headers['user-agent'],
        metadata: {
          format,
          filters: { action, resourceType, userId, startDate, endDate },
        },
      });

      // Stream all matching logs (no pagination limit — up to 10k rows max)
      const result = await this.service.getAuditLogs(
        req.organizationId as string,
        {
          page: 1,
          limit: 10_000,
          action: action as string | undefined,
          resourceType: resourceType as string | undefined,
          userId: userId as string | undefined,
          startDate: startDate ? new Date(startDate as string) : undefined,
          endDate: endDate ? new Date(endDate as string) : undefined,
        },
      );

      const logs = result.data;
      const ts = new Date().toISOString().split('T')[0];

      if (format === 'json') {
        res.setHeader('Content-Type', 'application/json');
        res.setHeader(
          'Content-Disposition',
          `attachment; filename="audit-log-${ts}.json"`,
        );
        return res.status(200).json({
          exportedAt: new Date().toISOString(),
          count: logs.length,
          logs,
        });
      }

      // CSV
      const headers = [
        'id',
        'createdAt',
        'action',
        'resourceType',
        'resourceId',
        'userId',
        'ipAddress',
        'status',
      ];
      const csvRows = [
        headers.join(','),
        ...logs.map((log: any) =>
          headers.map((h) => JSON.stringify(log[h] ?? '')).join(','),
        ),
      ];

      res.setHeader('Content-Type', 'text/csv');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="audit-log-${ts}.csv"`,
      );
      return res.status(200).send(csvRows.join('\n'));
    } catch (err) {
      return next(err);
    }
  };

  verifyIntegrity = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.verifyIntegrity(
        req.organizationId as string,
      );

      const clientIp =
        (req.headers['x-forwarded-for'] as string) ||
        req.ip ||
        req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      await this.service.log({
        organizationId: req.organizationId as string,
        userId: req.user?.id,
        action: 'AUDIT_LOG_VERIFY',
        resourceType: 'SYSTEM',
        ipAddress: typeof clientIp === 'string' ? clientIp : undefined,
        userAgent,
        status: result.isValid ? 'SUCCESS' : 'FAILURE',
        metadata: {
          isValid: result.isValid,
          tamperedCount: result.tamperedLogIds.length,
        },
      });

      return this.sendResponse(
        res,
        result,
        'Audit log integrity check completed successfully',
      );
    } catch (err) {
      return next(err);
    }
  };
}
