import { formatISO } from 'date-fns';
import { NextFunction, Request, Response } from 'express';
import { FORMATTED_RESPONSE } from '../base/base.controller.js';

export class ResponseInterceptor {
  static handle(req: Request, res: Response, next: NextFunction) {
    const originalJson = res.json.bind(res);

    res.json = (body?: Record<PropertyKey, unknown>) => {
      if (body?.[FORMATTED_RESPONSE] || body?.success === false) {
        if (body?.[FORMATTED_RESPONSE]) {
          delete body[FORMATTED_RESPONSE];
        }
        return originalJson(body);
      }

      const statusCode = res.statusCode || 200;

      const response = {
        success: statusCode < 400,
        statusCode,
        message: body?.message || 'Request successful',
        data: body?.data ?? body ?? null,
        meta: {
          timestamp: formatISO(new Date()),
          path: req.originalUrl,
        },
      };

      return originalJson(response);
    };

    next();
  }
}
