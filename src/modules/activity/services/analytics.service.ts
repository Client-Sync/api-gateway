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

export class AnalyticsService extends BaseService {
  private projectRepo = AppDataSource.getRepository(Project);
  private memberRepo = AppDataSource.getRepository(OrganizationMember);
  private logRepo = AppDataSource.getRepository(ActivityLog);
  private taskRepo = AppDataSource.getRepository(Task);
  private meetingRepo = AppDataSource.getRepository(Meeting);
  private subRepo = AppDataSource.getRepository(Subscription);

  async getDashboardStats(organizationId: string, userId?: string) {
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
    ] = await Promise.all([
      this.projectRepo.count({ where: { organizationId, isArchived: false } }),
      this.memberRepo.count({ where: { organizationId, deletedAt: IsNull() } }),
      this.taskRepo.count({
        where: {
          organizationId,
          status: Not(TaskStatus.DONE),
          isArchived: false,
        },
      }),
      this.taskRepo.count({
        where: {
          organizationId,
          status: TaskStatus.DONE,
          isArchived: false,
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
          user: true
        } as any,
      }),
      this.subRepo.findOne({ where: { organizationId } }),
      this.projectRepo.find({ where: { organizationId, isArchived: false } }),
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
            project: true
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
            project: true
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
            project: true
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
            project: true
          } as any,
    });

    // 4. Fetch Active & Recently Active Members
    const activeMembers = await this.memberRepo.find({
      where: { organizationId, deletedAt: IsNull() },
      relations: {
        user: true,
        roles: {
          role: true
        }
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

    return {
      projectCount,
      memberCount,
      activeTasksCount,
      completedTasksCount,
      activeMeetingsCount,
      statusBreakdown,
      recentActivity,
      userTasks,
      activeMeetings,
      activeMembers,
      subscription: subscriptionOverview,
      insights,
    };
  }
}
