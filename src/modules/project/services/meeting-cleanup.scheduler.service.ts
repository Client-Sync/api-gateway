import { Logger } from '../../../common/logger/logger.js';
import { MeetingService } from './meeting.service.js';

/**
 * Periodically completes ONGOING meetings whose LiveKit room has gone empty,
 * so abandoned instant meetings don't linger as "LIVE NOW" forever.
 */
export class MeetingCleanupScheduler {
  private service = new MeetingService();

  private async run() {
    try {
      await this.service.cleanupStaleMeetings();
    } catch (err) {
      Logger.error('[MeetingCleanup] Error during cleanup:', err);
    }
  }

  startScheduler() {
    // First sweep shortly after startup, then every 5 minutes.
    setTimeout(() => this.run(), 20000);
    setInterval(() => this.run(), 5 * 60 * 1000);
    Logger.info('[MeetingCleanup] Scheduler registered (runs every 5m).');
  }
}
