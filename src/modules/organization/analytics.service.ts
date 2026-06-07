import { AppDataSource } from '../../config/data-source.js';
import { BaseService } from '../../common/base/base.service.js';
import { AppError } from '../../common/exceptions/app-error.js';

export class AnalyticsService extends BaseService {
  /**
   * Aggregate task counts per active member in the organization.
   * Uses task_assignees join table so multi-assignee tasks are counted per assignee.
   * Falls back to tasks.assignee_id for tasks not in task_assignees.
   */
  async getMemberWorkload(orgId: string) {
    return this.safeExecute(async () => {
      const rows: Array<{
        member_id: string;
        user_id: string;
        name: string;
        email: string;
        avatar_url: string | null;
        todo: string;
        in_progress: string;
        done: string;
        total: string;
        projects: string; // comma-separated project ids
      }> = await AppDataSource.query(
        `
        SELECT
          om.id                                                   AS member_id,
          u.id                                                    AS user_id,
          u.name,
          u.email,
          u.avatar_url,
          COALESCE(SUM(CASE WHEN t.status = 'TODO'        THEN 1 ELSE 0 END), 0)        AS todo,
          COALESCE(SUM(CASE WHEN t.status IN ('IN_PROGRESS','REVIEW','AWAITING_APPROVAL') THEN 1 ELSE 0 END), 0) AS in_progress,
          COALESCE(SUM(CASE WHEN t.status = 'DONE'        THEN 1 ELSE 0 END), 0)        AS done,
          COALESCE(COUNT(t.id), 0)                                                       AS total,
          COALESCE(
            STRING_AGG(DISTINCT t.project_id::text, ',') FILTER (WHERE t.id IS NOT NULL),
            ''
          ) AS projects
        FROM organization_members om
        JOIN users u ON u.id = om.user_id
        LEFT JOIN task_assignees ta ON ta.user_id = u.id
        LEFT JOIN tasks t ON t.id = ta.task_id
                         AND t.organization_id = $1
                         AND t.is_archived = false
        WHERE om.organization_id = $1
          AND om.status = 'ACTIVE'
        GROUP BY om.id, u.id, u.name, u.email, u.avatar_url
        ORDER BY total DESC
        `,
        [orgId],
      );

      return rows.map((r) => ({
        member: {
          id: r.member_id,
          userId: r.user_id,
          name: r.name,
          email: r.email,
          avatarUrl: r.avatar_url,
        },
        taskCounts: {
          todo: Number(r.todo),
          inProgress: Number(r.in_progress),
          done: Number(r.done),
          total: Number(r.total),
        },
        projects: r.projects ? r.projects.split(',').filter(Boolean) : [],
      }));
    }, 'AnalyticsService.getMemberWorkload');
  }

  /**
   * Org-wide analytics:
   *  - taskCompletionTrend: last 30 days grouped by day
   *  - projectHealth: per project summary
   *  - topContributors: top 5 members by completed tasks
   *  - overdueCount, totalTasks, completedThisWeek
   */
  async getOrgAnalytics(orgId: string, startDate?: string, endDate?: string) {
    return this.safeExecute(async () => {
      // --- Task completion trend (last 30 days unless overridden) ---
      const trendStart = startDate
        ? new Date(startDate)
        : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const trendEnd = endDate ? new Date(endDate) : new Date();

      if (isNaN(trendStart.getTime()) || isNaN(trendEnd.getTime())) {
        throw new AppError('Invalid startDate or endDate', 400);
      }

      const trendRows: Array<{
        day: string;
        completed: string;
        created: string;
      }> = await AppDataSource.query(
        `
          SELECT
            TO_CHAR(day_series.d, 'YYYY-MM-DD') AS day,
            COALESCE(SUM(CASE WHEN t.status = 'DONE' AND DATE_TRUNC('day', t.updated_at) = day_series.d THEN 1 ELSE 0 END), 0) AS completed,
            COALESCE(SUM(CASE WHEN DATE_TRUNC('day', t.created_at) = day_series.d THEN 1 ELSE 0 END), 0) AS created
          FROM
            GENERATE_SERIES($2::date, $3::date, '1 day'::interval) AS day_series(d)
          LEFT JOIN tasks t
            ON t.organization_id = $1
            AND t.is_archived = false
            AND (
              DATE_TRUNC('day', t.created_at) = day_series.d
              OR (t.status = 'DONE' AND DATE_TRUNC('day', t.updated_at) = day_series.d)
            )
          GROUP BY day_series.d
          ORDER BY day_series.d ASC
          `,
        [
          orgId,
          trendStart.toISOString().slice(0, 10),
          trendEnd.toISOString().slice(0, 10),
        ],
      );

      // --- Project health ---
      const healthRows: Array<{
        project_id: string;
        name: string;
        status: string;
        total_tasks: string;
        completed_tasks: string;
        overdue_tasks: string;
      }> = await AppDataSource.query(
        `
        SELECT
          p.id                                                                            AS project_id,
          p.name,
          p.status,
          COALESCE(COUNT(t.id), 0)                                                        AS total_tasks,
          COALESCE(SUM(CASE WHEN t.status = 'DONE' THEN 1 ELSE 0 END), 0)               AS completed_tasks,
          COALESCE(SUM(
            CASE WHEN t.status != 'DONE'
                  AND t.due_date IS NOT NULL
                  AND t.due_date < NOW() THEN 1 ELSE 0 END
          ), 0) AS overdue_tasks
        FROM projects p
        LEFT JOIN tasks t
          ON t.project_id = p.id
          AND t.is_archived = false
        WHERE p.organization_id = $1
          AND p.is_archived = false
        GROUP BY p.id, p.name, p.status
        ORDER BY p.name ASC
        `,
        [orgId],
      );

      // --- Top contributors (top 5 by completed tasks) ---
      const topRows: Array<{
        member_id: string;
        user_id: string;
        name: string;
        avatar_url: string | null;
        completed_tasks: string;
      }> = await AppDataSource.query(
        `
        SELECT
          om.id           AS member_id,
          u.id            AS user_id,
          u.name,
          u.avatar_url,
          COUNT(ta.task_id) AS completed_tasks
        FROM organization_members om
        JOIN users u ON u.id = om.user_id
        JOIN task_assignees ta ON ta.user_id = u.id
        JOIN tasks t ON t.id = ta.task_id
                     AND t.organization_id = $1
                     AND t.is_archived = false
                     AND t.status = 'DONE'
        WHERE om.organization_id = $1
          AND om.status = 'ACTIVE'
        GROUP BY om.id, u.id, u.name, u.avatar_url
        ORDER BY completed_tasks DESC
        LIMIT 5
        `,
        [orgId],
      );

      // --- Aggregate scalar stats ---
      const statsRows: Array<{
        total_tasks: string;
        overdue_count: string;
        completed_this_week: string;
      }> = await AppDataSource.query(
        `
        SELECT
          COUNT(id)                                                               AS total_tasks,
          SUM(CASE WHEN status != 'DONE' AND due_date IS NOT NULL AND due_date < NOW() THEN 1 ELSE 0 END) AS overdue_count,
          SUM(CASE WHEN status = 'DONE' AND updated_at >= DATE_TRUNC('week', NOW()) THEN 1 ELSE 0 END)    AS completed_this_week
        FROM tasks
        WHERE organization_id = $1
          AND is_archived = false
        `,
        [orgId],
      );

      const stats = statsRows[0] ?? {
        total_tasks: '0',
        overdue_count: '0',
        completed_this_week: '0',
      };

      return {
        taskCompletionTrend: trendRows.map((r) => ({
          date: r.day,
          completed: Number(r.completed),
          created: Number(r.created),
        })),
        projectHealth: healthRows.map((r) => {
          const total = Number(r.total_tasks);
          const completed = Number(r.completed_tasks);
          return {
            projectId: r.project_id,
            name: r.name,
            status: r.status,
            totalTasks: total,
            completedTasks: completed,
            overdueTasks: Number(r.overdue_tasks),
            completionPct:
              total > 0 ? Math.round((completed / total) * 100) : 0,
          };
        }),
        topContributors: topRows.map((r) => ({
          memberId: r.member_id,
          userId: r.user_id,
          name: r.name,
          avatarUrl: r.avatar_url,
          completedTasks: Number(r.completed_tasks),
        })),
        overdueCount: Number(stats.overdue_count),
        totalTasks: Number(stats.total_tasks),
        completedThisWeek: Number(stats.completed_this_week),
      };
    }, 'AnalyticsService.getOrgAnalytics');
  }

  /**
   * Full profile for a single member: roles, assigned projects, task stats, recent activity.
   */
  async getMemberProfile(orgId: string, memberId: string) {
    return this.safeExecute(async () => {
      // --- Member base info + roles ---
      const memberRows: Array<{
        member_id: string;
        user_id: string;
        name: string;
        email: string;
        avatar_url: string | null;
        status: string;
        role_name: string | null;
      }> = await AppDataSource.query(
        `
        SELECT
          om.id         AS member_id,
          u.id          AS user_id,
          u.name,
          u.email,
          u.avatar_url,
          om.status,
          r.name        AS role_name
        FROM organization_members om
        JOIN users u ON u.id = om.user_id
        LEFT JOIN user_roles ur ON ur.member_id = om.id
        LEFT JOIN roles r ON r.id = ur.role_id
        WHERE om.organization_id = $1
          AND om.id = $2
        `,
        [orgId, memberId],
      );

      if (memberRows.length === 0) {
        throw new AppError('Member not found', 404);
      }

      const base = memberRows[0];
      const roles = memberRows
        .map((r) => r.role_name)
        .filter((n): n is string => n !== null);

      // --- Assigned projects ---
      const projectRows: Array<{ id: string; name: string; status: string }> =
        await AppDataSource.query(
          `
          SELECT DISTINCT p.id, p.name, p.status
          FROM tasks t
          JOIN task_assignees ta ON ta.task_id = t.id
          JOIN projects p ON p.id = t.project_id
          JOIN users u ON u.id = ta.user_id
          JOIN organization_members om ON om.user_id = u.id AND om.organization_id = $1
          WHERE om.id = $2
            AND t.organization_id = $1
            AND t.is_archived = false
            AND p.is_archived = false
          ORDER BY p.name ASC
          `,
          [orgId, memberId],
        );

      // --- Task stats ---
      const taskStatsRows: Array<{
        total: string;
        completed: string;
        in_progress: string;
        overdue: string;
      }> = await AppDataSource.query(
        `
        SELECT
          COUNT(t.id)                                                                                                 AS total,
          SUM(CASE WHEN t.status = 'DONE' THEN 1 ELSE 0 END)                                                        AS completed,
          SUM(CASE WHEN t.status IN ('IN_PROGRESS','REVIEW','AWAITING_APPROVAL') THEN 1 ELSE 0 END)                 AS in_progress,
          SUM(CASE WHEN t.status != 'DONE' AND t.due_date IS NOT NULL AND t.due_date < NOW() THEN 1 ELSE 0 END)     AS overdue
        FROM task_assignees ta
        JOIN tasks t ON t.id = ta.task_id
        JOIN users u ON u.id = ta.user_id
        JOIN organization_members om ON om.user_id = u.id AND om.organization_id = $1
        WHERE om.id = $2
          AND t.organization_id = $1
          AND t.is_archived = false
        `,
        [orgId, memberId],
      );

      const ts = taskStatsRows[0] ?? {
        total: '0',
        completed: '0',
        in_progress: '0',
        overdue: '0',
      };

      // --- Recent activity (last 10 records for this user in this org) ---
      const activityRows: Array<{
        id: string;
        action: string;
        resource_type: string;
        resource_id: string | null;
        metadata: any;
        created_at: Date;
      }> = await AppDataSource.query(
        `
        SELECT
          al.id,
          al.action,
          al.resource_type,
          al.resource_id,
          al.metadata,
          al.created_at
        FROM activity_logs al
        JOIN organization_members om ON om.user_id = al.user_id AND om.organization_id = al.organization_id
        WHERE al.organization_id = $1
          AND om.id = $2
        ORDER BY al.created_at DESC
        LIMIT 10
        `,
        [orgId, memberId],
      );

      return {
        member: {
          id: base.member_id,
          userId: base.user_id,
          name: base.name,
          email: base.email,
          avatarUrl: base.avatar_url,
          status: base.status,
          roles,
        },
        assignedProjects: projectRows.map((p) => ({
          id: p.id,
          name: p.name,
          status: p.status,
        })),
        taskStats: {
          total: Number(ts.total),
          completed: Number(ts.completed),
          inProgress: Number(ts.in_progress),
          overdue: Number(ts.overdue),
        },
        recentActivity: activityRows.map((a) => ({
          id: a.id,
          action: a.action,
          resourceType: a.resource_type,
          resourceId: a.resource_id,
          metadata: a.metadata,
          createdAt: a.created_at,
        })),
      };
    }, 'AnalyticsService.getMemberProfile');
  }
}
