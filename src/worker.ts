import 'reflect-metadata';
import { Logger } from './common/logger/logger.js';
import { AppDataSource } from './config/data-source.js';
import { startWorkers, stopWorkers } from './config/queue.js';

class WorkerProcess {
  async start() {
    try {
      Logger.info('[Worker] Initializing database...');
      await AppDataSource.initialize();
      Logger.info('[Worker] Database connected');

      startWorkers();
      Logger.info('[Worker] All BullMQ workers running');

      this.setupGracefulShutdown();
      this.setupProcessHandlers();
    } catch (err) {
      Logger.error('[Worker] Failed to start', err);
      process.exit(1);
    }
  }

  private setupGracefulShutdown() {
    const shutdown = async (signal: string) => {
      Logger.warn(`[Worker] Received ${signal} — shutting down`);
      try {
        await stopWorkers();
        if (AppDataSource.isInitialized) await AppDataSource.destroy();
        process.exit(0);
      } catch (err) {
        Logger.error('[Worker] Shutdown error', err);
        process.exit(1);
      }
    };
    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));
  }

  private setupProcessHandlers() {
    process.on('unhandledRejection', (reason) => {
      Logger.error('[Worker] Unhandled Rejection', reason);
    });
    process.on('uncaughtException', (err) => {
      Logger.error('[Worker] Uncaught Exception — exiting', err);
      process.exit(1);
    });
  }
}

new WorkerProcess().start();
