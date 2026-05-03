import { AppError } from '../exceptions/app-error.js';
import { Logger } from '../logger/logger.js';

export abstract class BaseService {
  protected logger = Logger;

  protected async safeExecute<T>(
    fn: () => Promise<T>,
    context?: string,
  ): Promise<T> {
    try {
      return await fn();
    } catch (err: unknown) {
      const errorMessage = err instanceof Error ? err.message : 'Unknown error';

      this.logger.error(`${context || 'Service error'}: ${errorMessage}`);

      if (err instanceof AppError) {
        throw err;
      }

      throw new AppError(errorMessage || 'Internal Server Error', 500, false);
    }
  }
}
