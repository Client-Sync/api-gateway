import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError } from '../exceptions/app-error.js';
import { Logger } from '../logger/logger.js';
import { env } from '../../config/env.js';

export class ErrorMiddleware {
  static handle(
    err: unknown,
    req: Request,
    res: Response,
    _next: NextFunction,
  ) {
    if (err instanceof ZodError) {
      const fieldErrors = err.errors.map((e) => ({
        field: e.path.join('.'),
        message: e.message,
      }));

      Logger.warn(
        `Validation error on ${req.method} ${req.originalUrl}: ${JSON.stringify(fieldErrors)}`,
      );

      res.status(422).json({
        success: false,
        statusCode: 422,
        message: 'Validation failed',
        errors: fieldErrors,
        data: null,
        meta: {
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        },
      });
      return;
    }

    if (err instanceof AppError) {
      Logger.warn(
        `${req.method} ${req.originalUrl} - ${err.statusCode}: ${err.message}`,
      );

      res.status(err.statusCode).json({
        success: false,
        statusCode: err.statusCode,
        message: err.message,
        data: null,
        meta: {
          timestamp: new Date().toISOString(),
          path: req.originalUrl,
        },
      });
      return;
    }

    const errorMessage = err instanceof Error ? err.message : 'Unknown error';

    Logger.error(`Unexpected error on ${req.method} ${req.originalUrl}`, err);

    res.status(500).json({
      success: false,
      statusCode: 500,
      message: env.isProduction ? 'Internal Server Error' : errorMessage,
      data: null,
      meta: {
        timestamp: new Date().toISOString(),
        path: req.originalUrl,
      },
    });
  }
}
