import { NextFunction, Request, Response } from 'express';
import { Logger } from '../logger/logger.js';

export class RequestLogger {
  static log(req: Request, res: Response, next: NextFunction) {
    const start = Date.now();

    res.on('finish', () => {
      const duration = Date.now() - start;

      Logger.info(
        `${req.method} ${req.originalUrl} ${res.statusCode} - ${duration}ms`,
      );
    });

    next();
  }
}
