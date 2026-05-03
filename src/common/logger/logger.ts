import winston from 'winston';
import { env } from '../../config/env.js';

const { combine, timestamp, printf, colorize, json } = winston.format;

const consoleFormat = printf(({ level, message, timestamp }) => {
  return `[${timestamp}] ${level.toUpperCase()}: ${message}`;
});

const fileFormat = combine(timestamp(), json());

export class Logger {
  private static instance = winston.createLogger({
    level: env.logLevel,
    transports: [
      new winston.transports.Console({
        format: combine(timestamp(), colorize(), consoleFormat),
      }),

      new winston.transports.File({
        filename: 'logs/error.log',
        level: 'error',
        format: fileFormat,
        maxsize: 5 * 1024 * 1024,
        maxFiles: 5,
      }),

      new winston.transports.File({
        filename: 'logs/combined.log',
        format: fileFormat,
        maxsize: 10 * 1024 * 1024,
        maxFiles: 10,
      }),
    ],
  });

  static info(message: string) {
    this.instance.info(message);
  }

  static error(message: string, meta?: unknown) {
    this.instance.error(`${message} ${meta ? JSON.stringify(meta) : ''}`);
  }

  static warn(message: string) {
    this.instance.warn(message);
  }

  static debug(message: string) {
    this.instance.debug(message);
  }
}
