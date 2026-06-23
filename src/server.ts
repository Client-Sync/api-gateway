import http from 'node:http';
import 'reflect-metadata';
import app from './app.js';
import { Logger } from './common/logger/logger.js';
import { seedAdmin } from './common/utils/admin-seeder.js';
import { AppDataSource } from './config/data-source.js';
import { env } from './config/env.js';
import { stopWorkers } from './config/queue.js';
import { initSocket } from './config/socket.js';
import { MaintenanceScheduler } from './modules/activity/services/maintenance.scheduler.js';
import { ReportScheduler } from './modules/organization/services/report.scheduler.js';
import { UsageBillingScheduler } from './modules/organization/services/usage-billing.scheduler.js';
import { DueDateNotificationService } from './modules/project/services/due-date-notification.service.js';
import { MeetingCleanupScheduler } from './modules/project/services/meeting-cleanup.scheduler.service.js';
import { RecurrenceSchedulerService } from './modules/project/services/recurrence-scheduler.service.js';
import { TrialExpirationService } from './modules/project/services/trial-expiration.service.js';

class Server {
  private server?: http.Server;
  private isShuttingDown = false;

  async start() {
    try {
      Logger.info('Initializing database...');

      let retries = 5;
      let delay = 1000;
      while (retries > 0) {
        try {
          await AppDataSource.initialize();
          break;
        } catch (err) {
          retries--;
          Logger.warn(
            `Database connection failed. Retrying in ${delay}ms... (${retries} retries left)`,
          );
          if (retries === 0) throw err;
          await new Promise((res) => setTimeout(res, delay));
          delay *= 2;
        }
      }

      Logger.info('Database connected successfully');

      await seedAdmin();

      this.server = app.listen(env.port, () => {
        Logger.info(`Server running on port ${env.port} [${env.nodeEnv}]`);
      });

      initSocket(this.server);

      new DueDateNotificationService().startScheduler();
      new RecurrenceSchedulerService().startScheduler();
      new TrialExpirationService().startScheduler();
      new UsageBillingScheduler().startScheduler();
      new MaintenanceScheduler().startScheduler();
      new ReportScheduler().startScheduler();
      new MeetingCleanupScheduler().startScheduler();

      this.setupGracefulShutdown();
      this.setupProcessHandlers();
    } catch (err) {
      Logger.error(
        'Failed to start server',
        err instanceof Error ? err.message : err,
      );
      if (err instanceof Error && err.stack) {
        Logger.error(err.stack);
      }
      process.exit(1);
    }
  }

  private setupGracefulShutdown() {
    const shutdown = async (signal: string) => {
      if (this.isShuttingDown) return;
      this.isShuttingDown = true;

      Logger.warn(`Received ${signal}. Starting graceful shutdown...`);

      const forceExitTimeout = setTimeout(() => {
        Logger.error('Graceful shutdown timed out. Forcing exit.');
        process.exit(1);
      }, 10000);

      forceExitTimeout.unref();

      try {
        const server = this.server;
        if (server) {
          await new Promise<void>((resolve) => {
            server.close(() => {
              Logger.info('HTTP server closed');
              resolve();
            });
          });
        }

        if (AppDataSource.isInitialized) {
          await AppDataSource.destroy();
          Logger.info('Database connection closed');
        }

        await stopWorkers();

        process.exit(0);
      } catch (err) {
        Logger.error('Error during graceful shutdown', err);
        process.exit(1);
      }
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  }

  private setupProcessHandlers() {
    process.on('unhandledRejection', (reason) => {
      Logger.error('Unhandled Promise Rejection', reason);
    });

    process.on('uncaughtException', (err) => {
      Logger.error('Uncaught Exception — shutting down', err);
      process.exit(1);
    });
  }
}

new Server().start();
