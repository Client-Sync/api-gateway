import { AppDataSource } from '../../../config/data-source.js';
import { Logger } from '../../../common/logger/logger.js';

interface ExportData {
  exportedAt: string;
  user: Record<string, any>;
  organizations: Record<string, any>[];
  projects: Record<string, any>[];
  tasks: Record<string, any>[];
  timeEntries: Record<string, any>[];
  comments: Record<string, any>[];
  activityLogs: Record<string, any>[];
}

/**
 * GDPR-compliant data export service.
 *
 * Exports all user data across all organizations they belong to.
 * Returns structured JSON suitable for download.
 */
export class DataExportService {
  /**
   * Export all data for a user (GDPR Article 20 — Right to Data Portability).
   */
  async exportUserData(userId: string): Promise<ExportData> {
    Logger.info(`[DataExport] Starting full export for user ${userId}`);

    const [user, organizations, projects, tasks, timeEntries, comments, activityLogs] =
      await Promise.all([
        this.exportUser(userId),
        this.exportOrganizations(userId),
        this.exportProjects(userId),
        this.exportTasks(userId),
        this.exportTimeEntries(userId),
        this.exportComments(userId),
        this.exportActivityLogs(userId),
      ]);

    Logger.info(`[DataExport] Export complete for user ${userId}`);

    return {
      exportedAt: new Date().toISOString(),
      user,
      organizations,
      projects,
      tasks,
      timeEntries,
      comments,
      activityLogs,
    };
  }

  /**
   * Delete all user data (GDPR Article 17 — Right to Erasure).
   * Soft-deletes where possible, hard-deletes anonymous data.
   */
  async deleteUserData(userId: string): Promise<{ deletedCounts: Record<string, number> }> {
    Logger.warn(`[DataExport] Starting data deletion for user ${userId}`);

    const counts: Record<string, number> = {};

    // Soft-delete comments
    const comments = await AppDataSource.query(
      `UPDATE comments SET deleted_at = NOW() WHERE user_id = $1 AND deleted_at IS NULL RETURNING id`,
      [userId],
    );
    counts.comments = comments.length;

    // Remove task assignments
    const assignments = await AppDataSource.query(
      `DELETE FROM task_assignees WHERE user_id = $1 RETURNING id`,
      [userId],
    );
    counts.taskAssignments = assignments.length;

    // Soft-delete time entries
    const timeEntries = await AppDataSource.query(
      `UPDATE time_entries SET deleted_at = NOW() WHERE user_id = $1 AND deleted_at IS NULL RETURNING id`,
      [userId],
    );
    counts.timeEntries = timeEntries.length;

    // Remove org memberships (soft-delete)
    const memberships = await AppDataSource.query(
      `UPDATE organization_members SET deleted_at = NOW() WHERE user_id = $1 AND deleted_at IS NULL RETURNING id`,
      [userId],
    );
    counts.organizationMemberships = memberships.length;

    // Remove project memberships
    const projectMembers = await AppDataSource.query(
      `DELETE FROM project_members WHERE user_id = $1 RETURNING id`,
      [userId],
    );
    counts.projectMemberships = projectMembers.length;

    // Anonymize activity logs (keep for audit trail but remove PII)
    const activities = await AppDataSource.query(
      `UPDATE activity_logs SET user_id = NULL, ip_address = NULL, user_agent = NULL WHERE user_id = $1 RETURNING id`,
      [userId],
    );
    counts.activityLogsAnonymized = activities.length;

    // Anonymize user record (don't delete — keep for referential integrity)
    await AppDataSource.query(
      `UPDATE users SET name = 'Deleted User', email = $2, bio = NULL, avatar_url = NULL, password = '' WHERE id = $1`,
      [userId, `deleted_${userId}@deleted.local`],
    );
    counts.userAnonymized = 1;

    Logger.warn(`[DataExport] Data deletion complete for user ${userId}: ${JSON.stringify(counts)}`);
    return { deletedCounts: counts };
  }

  // ─── Private Export Methods ───

  private async exportUser(userId: string): Promise<Record<string, any>> {
    const rows = await AppDataSource.query(
      `SELECT id, name, email, bio, avatar_url, is_email_verified, created_at, updated_at
       FROM users WHERE id = $1`,
      [userId],
    );
    return rows[0] || {};
  }

  private async exportOrganizations(userId: string): Promise<Record<string, any>[]> {
    return AppDataSource.query(
      `SELECT o.id, o.name, o.slug, om.created_at as joined_at
       FROM organizations o
       JOIN organization_members om ON om.organization_id = o.id
       WHERE om.user_id = $1 AND om.deleted_at IS NULL`,
      [userId],
    );
  }

  private async exportProjects(userId: string): Promise<Record<string, any>[]> {
    return AppDataSource.query(
      `SELECT DISTINCT p.id, p.name, p.description, p.organization_id, p.created_at
       FROM projects p
       JOIN project_members pm ON pm.project_id = p.id
       WHERE pm.user_id = $1 AND p.deleted_at IS NULL`,
      [userId],
    );
  }

  private async exportTasks(userId: string): Promise<Record<string, any>[]> {
    return AppDataSource.query(
      `SELECT t.id, t.name, t.description, t.status, t.priority, t.project_id, t.created_at
       FROM tasks t
       JOIN task_assignees ta ON ta.task_id = t.id
       WHERE ta.user_id = $1 AND t.deleted_at IS NULL`,
      [userId],
    );
  }

  private async exportTimeEntries(userId: string): Promise<Record<string, any>[]> {
    return AppDataSource.query(
      `SELECT id, description, started_at, ended_at, duration_minutes, task_id, project_id, created_at
       FROM time_entries
       WHERE user_id = $1 AND deleted_at IS NULL`,
      [userId],
    );
  }

  private async exportComments(userId: string): Promise<Record<string, any>[]> {
    return AppDataSource.query(
      `SELECT id, content, task_id, created_at
       FROM comments
       WHERE user_id = $1 AND deleted_at IS NULL`,
      [userId],
    );
  }

  private async exportActivityLogs(userId: string): Promise<Record<string, any>[]> {
    return AppDataSource.query(
      `SELECT id, action, resource_type, resource_id, created_at
       FROM activity_logs
       WHERE user_id = $1
       ORDER BY created_at DESC LIMIT 1000`,
      [userId],
    );
  }
}
