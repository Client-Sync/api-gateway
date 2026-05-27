import { Request, Response, NextFunction } from 'express';
import { BaseController } from '../../../common/base/base.controller.js';
import { ActivityService } from '../services/activity.service.js';

export class ActivityController extends BaseController {
  constructor(private readonly service = new ActivityService()) {
    super();
  }

  getLogs = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const logs = await this.service.getLogs(req.organizationId!);
      return this.sendResponse(
        res,
        logs,
        'Activity logs retrieved successfully',
      );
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
        organizationId: req.organizationId!,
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

      const result = await this.service.getAuditLogs(req.organizationId!, {
        page: page ? Number(page) : 1,
        limit: limit ? Number(limit) : 50,
        action: action as string | undefined,
        resourceType: resourceType as string | undefined,
        userId: userId as string | undefined,
        search: search as string | undefined,
        ipAddress: ipAddress as string | undefined,
      });

      return this.sendResponse(
        res,
        result,
        'Audit logs retrieved successfully',
      );
    } catch (err) {
      return next(err);
    }
  };

  verifyIntegrity = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await this.service.verifyIntegrity(req.organizationId!);

      const clientIp =
        (req.headers['x-forwarded-for'] as string) ||
        req.ip ||
        req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      await this.service.log({
        organizationId: req.organizationId!,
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
