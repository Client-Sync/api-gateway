import { AppDataSource } from '../../../config/data-source.js';
import { Project } from '../../project/entities/project.entity.js';
import { OrganizationMember } from '../../organization/entities/organization-member.entity.js';
import { ActivityLog } from '../../activity/entities/activity-log.entity.js';
import { Task, TaskStatus } from '../../project/entities/task.entity.js';
import {
  Meeting,
  MeetingStatus,
} from '../../project/entities/meeting.entity.js';
import {
  Subscription,
  SubscriptionPlan,
} from '../../organization/entities/subscription.entity.js';
import { BILLING_CONFIG } from '../../../config/billing.config.js';
import { BaseService } from '../../../common/base/base.service.js';
import { LessThan, MoreThanOrEqual, IsNull, Not } from 'typeorm';

const STATS_CACHE_TTL = 30; // seconds — short enough to feel live, long enough to absorb storms
const STATS_CACHE_PREFIX = 'dashboard-stats:';

export class AnalyticsService extends BaseService {
  private projectRepo = AppDataSource.getRepository(Project);
  private memberRepo = AppDataSource.getRepository(OrganizationMember);
  private logRepo = AppDataSource.getRepository(ActivityLog);
  private taskRepo = AppDataSource.getRepository(Task);
  private meetingRepo = AppDataSource.getRepository(Meeting);
  private subRepo = AppDataSource.getRepository(Subscription);

  /** Invalidate the cached stats for an org (call on any mutating activity event) */
  static async invalidateCache(organizationId: string): Promise<void> {
    try {
      const { redis } = await import('../../../config/redis.js');
      // Use a pattern delete — org stats are keyed by org+user
      const keys = await redis.keys(`${STATS_CACHE_PREFIX}${organizationId}:*`);
      if (keys.length > 0) await redis.del(...keys);
    } catch {
      // Non-critical — continue without cache
    }
  }

  async getDashboardStats(
    organizationId: string,
    userId?: string,
    startDate?: Date,
    endDate?: Date,
  ) {
    // Date-filtered requests bypass cache (too many cache key combinations)
    const hasDateFilter = !!(startDate || endDate);

    if (!hasDateFilter) {
      try {
        const { redis } = await import('../../../config/redis.js');
        const cacheKey = `${STATS_CACHE_PREFIX}${organizationId}:${userId ?? 'anon'}`;
        const cached = await redis.get(cacheKey);
        if (cached) {
          this.logger.debug(`[AnalyticsService] Cache hit: ${cacheKey}`);
          return JSON.parse(cached);
        }
      } catch {
        // fall through to DB
      }
    }
    const now = new Date();

    // 1. Fetch core stats counts in parallel
    const [
      projectCount,
      memberCount,
      activeTasksCount,
      completedTasksCount,
      activeMeetingsCount,
      recentActivity,
      subscription,
      allProjects,
      taskStatusRows,
      taskPriorityRows,
    ] = await Promise.all([
      this.projectRepo.count({ where: { organizationId, isArchived: false } }),
      this.memberRepo.count({ where: { organizationId, deletedAt: IsNull() } }),
      this.taskRepo.count({
        where: {
          organizationId,
          status: Not(TaskStatus.DONE),
          isArchived: false,
          ...(startDate && { createdAt: MoreThanOrEqual(startDate) }),
          ...(endDate && { createdAt: LessThan(endDate) }),
        },
      }),
      this.taskRepo.count({
        where: {
          organizationId,
          status: TaskStatus.DONE,
          isArchived: false,
          ...(startDate && { updatedAt: MoreThanOrEqual(startDate) }),
          ...(endDate && { updatedAt: LessThan(endDate) }),
        },
      }),
      this.meetingRepo.count({
        where: {
          organizationId,
          status: Not(MeetingStatus.COMPLETED),
        },
      }),
      this.logRepo.find({
        where: { organizationId },
        order: { createdAt: 'DESC' },
        take: 8,
        relations: {
          user: true,
        } as any,
      }),
      this.subRepo.findOne({ where: { organizationId } }),
      this.projectRepo.find({ where: { organizationId, isArchived: false } }),
      // Real per-status task counts
      AppDataSource.query(
        `SELECT status, COUNT(*)::int AS count FROM tasks
         WHERE organization_id = $1 AND is_archived = false
         GROUP BY status`,
        [organizationId],
      ) as Promise<Array<{ status: string; count: number }>>,
      // Real per-priority task counts
      AppDataSource.query(
        `SELECT priority, COUNT(*)::int AS count FROM tasks
         WHERE organization_id = $1 AND is_archived = false
         GROUP BY priority`,
        [organizationId],
      ) as Promise<Array<{ priority: string; count: number }>>,
    ]);

    // Calculate status breakdown for projects
    const statusBreakdown = allProjects.reduce((acc: any, p) => {
      acc[p.status] = (acc[p.status] || 0) + 1;
      return acc;
    }, {});

    // 2. Fetch User Tasks & Deadlines (Upcoming, Overdue, Assigned)
    let userTasks = {
      upcoming: [] as Task[],
      overdue: [] as Task[],
      assigned: [] as Task[],
    };

    if (userId) {
      const [upcoming, overdue, assigned] = await Promise.all([
        this.taskRepo.find({
          where: {
            organizationId,
            assigneeId: userId,
            status: Not(TaskStatus.DONE),
            isArchived: false,
            dueDate: MoreThanOrEqual(now),
          },
          order: { dueDate: 'ASC' },
          take: 5,
          relations: {
            project: true,
          } as any,
        }),
        this.taskRepo.find({
          where: {
            organizationId,
            assigneeId: userId,
            status: Not(TaskStatus.DONE),
            isArchived: false,
            dueDate: LessThan(now),
          },
          order: { dueDate: 'DESC' },
          take: 5,
          relations: {
            project: true,
          } as any,
        }),
        this.taskRepo.find({
          where: {
            organizationId,
            assigneeId: userId,
            status: Not(TaskStatus.DONE),
            isArchived: false,
          },
          order: { priority: 'DESC', createdAt: 'DESC' },
          take: 5,
          relations: {
            project: true,
          } as any,
        }),
      ]);

      userTasks = { upcoming, overdue, assigned };
    }

    // 3. Fetch Active & Upcoming Meetings
    const activeMeetings = await this.meetingRepo.find({
      where: {
        organizationId,
        status: Not(MeetingStatus.COMPLETED),
      },
      order: { scheduledAt: 'ASC' },
      take: 5,
      relations: {
        project: true,
      } as any,
    });

    // 4. Fetch Active & Recently Active Members
    const activeMembers = await this.memberRepo.find({
      where: { organizationId, deletedAt: IsNull() },
      relations: {
        user: true,
        roles: {
          role: true,
        },
      } as any,
      order: { updatedAt: 'DESC' },
      take: 10,
    });

    // 5. Subscription Plan Status & Usage Limits
    const planName = subscription?.plan || SubscriptionPlan.FREE;
    const planLimits =
      BILLING_CONFIG.LIMITS[planName] ||
      BILLING_CONFIG.LIMITS[SubscriptionPlan.FREE];

    const subscriptionOverview = {
      plan: planName,
      status: subscription?.status || 'ACTIVE',
      currentPeriodEnd: subscription?.currentPeriodEnd || null,
      limits: {
        maxMembers: planLimits.MAX_MEMBERS,
        maxProjects: planLimits.MAX_PROJECTS,
        features: planLimits.FEATURES,
      },
      usage: {
        membersCount: memberCount,
        projectsCount: projectCount,
        memberLimitReached: memberCount >= planLimits.MAX_MEMBERS,
        projectLimitReached: projectCount >= planLimits.MAX_PROJECTS,
      },
    };

    // 6. Generate Smart Insights
    const insights: string[] = [];

    // Insight A: User Tasks Overdue
    if (userId) {
      const overdueCount = await this.taskRepo.count({
        where: {
          organizationId,
          assigneeId: userId,
          status: Not(TaskStatus.DONE),
          isArchived: false,
          dueDate: LessThan(now),
        },
      });
      if (overdueCount > 0) {
        insights.push(
          `You have ${overdueCount} overdue task${overdueCount > 1 ? 's' : ''}. Complete them as soon as possible.`,
        );
      }
    }

    // Insight B: Upcoming Meeting Alert
    const fifteenMinutesFromNow = new Date(now.getTime() + 15 * 60 * 1000);
    const meetingSoon = activeMeetings.find(
      (m) =>
        m.scheduledAt &&
        m.scheduledAt >= now &&
        m.scheduledAt <= fifteenMinutesFromNow,
    );
    if (meetingSoon) {
      insights.push(
        `Your meeting "${meetingSoon.title}" starts in less than 15 minutes.`,
      );
    }

    // Insight C: Subscription limit warnings
    if (memberCount >= planLimits.MAX_MEMBERS * 0.8) {
      insights.push(
        `You have reached ${Math.round((memberCount / planLimits.MAX_MEMBERS) * 100)}% of your team members limit. Consider upgrading.`,
      );
    }
    if (projectCount >= planLimits.MAX_PROJECTS * 0.8) {
      insights.push(
        `You have reached ${Math.round((projectCount / planLimits.MAX_PROJECTS) * 100)}% of your project count limit. Consider upgrading.`,
      );
    }

    // Convert task status/priority rows to plain objects
    const taskStatusBreakdown: Record<string, number> = {};
    for (const row of taskStatusRows) {
      taskStatusBreakdown[row.status] = Number(row.count);
    }

    const taskPriorityBreakdown: Record<string, number> = {};
    for (const row of taskPriorityRows) {
      taskPriorityBreakdown[row.priority] = Number(row.count);
    }

    const result = {
      projectCount,
      memberCount,
      activeTasksCount,
      completedTasksCount,
      activeMeetingsCount,
      statusBreakdown,
      taskStatusBreakdown,
      taskPriorityBreakdown,
      recentActivity,
      userTasks,
      activeMeetings,
      activeMembers,
      subscription: subscriptionOverview,
      insights,
    };

    // Only cache un-filtered results
    if (!hasDateFilter) {
      try {
        const { redis } = await import('../../../config/redis.js');
        const cacheKey = `${STATS_CACHE_PREFIX}${organizationId}:${userId ?? 'anon'}`;
        await redis.setex(cacheKey, STATS_CACHE_TTL, JSON.stringify(result));
      } catch {
        // Non-critical
      }
    }

    return result;
  }
}
