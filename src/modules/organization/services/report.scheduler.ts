import { AppDataSource } from '../../../config/data-source.js';
import { Logger } from '../../../common/logger/logger.js';
import { emailQueue } from '../../../config/queue.js';

/**
 * Weekly summary reports — runs every Monday at 8am UTC.
 * Sends a "last week's activity" email to all org admins/owners.
 *
 * Triggered by the MaintenanceScheduler (or a dedicated cron).
 */
export class ReportScheduler {
  private intervalHandle?: ReturnType<typeof setInterval>;

  startScheduler() {
    this.scheduleNext();
    Logger.info('[ReportScheduler] Weekly reports scheduled');
  }

  stopScheduler() {
    if (this.intervalHandle) clearInterval(this.intervalHandle);
  }

  private scheduleNext() {
    const msUntilNextMonday = this.msUntilNextMonday8am();
    Logger.info(
      `[ReportScheduler] Next weekly report in ${Math.round(msUntilNextMonday / 60000)} minutes`,
    );

    setTimeout(() => {
      this.sendWeeklyReports().catch((err) =>
        Logger.error('[ReportScheduler] Failed to send weekly reports', err),
      );
      // Re-schedule for the following week
      this.intervalHandle = setInterval(
        () => this.sendWeeklyReports(),
        7 * 24 * 60 * 60 * 1000,
      );
    }, msUntilNextMonday);
  }

  private msUntilNextMonday8am(): number {
    const now = new Date();
    const next = new Date(now);
    // Advance to Monday (day 1)
    const daysUntilMonday = (1 - now.getUTCDay() + 7) % 7 || 7;
    next.setUTCDate(now.getUTCDate() + daysUntilMonday);
    next.setUTCHours(8, 0, 0, 0);
    return Math.max(0, next.getTime() - now.getTime());
  }

  private async sendWeeklyReports() {
    try {
      const orgs = await AppDataSource.query(`
        SELECT DISTINCT o.id, o.name
        FROM organizations o
        INNER JOIN subscriptions s ON s.organization_id = o.id
        WHERE s.plan IN ('PRO', 'ENTERPRISE') AND s.status = 'ACTIVE'
        AND o.deleted_at IS NULL
        LIMIT 500
      `);

      Logger.info(
        `[ReportScheduler] Sending weekly reports to ${orgs.length} orgs`,
      );

      for (const org of orgs) {
        // Get admins/owners of this org
        const admins = await AppDataSource.query(
          `
          SELECT u.id, u.email, u.name
          FROM users u
          INNER JOIN organization_members om ON om.user_id = u.id AND om.organization_id = $1
          INNER JOIN user_roles ur ON ur.member_id = om.id
          INNER JOIN roles r ON r.id = ur.role_id AND r.name IN ('Owner', 'Admin')
          WHERE u.deleted_at IS NULL AND om.deleted_at IS NULL
          GROUP BY u.id
        `,
          [org.id],
        );

        // Get last-week stats
        const lastWeek = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
        const [stats] = await AppDataSource.query(
          `
          SELECT
            COUNT(DISTINCT CASE WHEN resource_type = 'TASK' AND action = 'TASK_CREATED' THEN resource_id END) as tasks_created,
            COUNT(DISTINCT CASE WHEN resource_type = 'TASK' AND action = 'TASK_COMPLETED' THEN resource_id END) as tasks_completed,
            COUNT(DISTINCT user_id) as active_users
          FROM activity_logs
          WHERE organization_id = $1 AND created_at >= $2 AND deleted_at IS NULL
        `,
          [org.id, lastWeek],
        );

        for (const admin of admins) {
          await emailQueue.add('weekly-report', {
            method: 'sendWeeklyReport',
            args: [admin.email, admin.name, org.name, stats],
          });
        }
      }
    } catch (err) {
      Logger.error('[ReportScheduler] Error sending weekly reports', err);
    }
  }
}
