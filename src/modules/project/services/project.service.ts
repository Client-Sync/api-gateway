import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { ProjectRepository } from '../repositories/project.repository.js';
import { Project, ProjectStatus } from '../entities/project.entity.js';
import { ActivityService } from '../../activity/services/activity.service.js';
import { UsageCacheService } from '../../../common/services/usage-cache.service.js';

export class ProjectService extends BaseService {
  constructor(
    private readonly projectRepo = new ProjectRepository(),
    private readonly activityService = new ActivityService(),
  ) {
    super();
  }

  getProjects = (
    organizationId: string,
    userId?: string,
    hasGlobalAccess = false,
    includeArchived = false,
  ) =>
    this.safeExecute(async () => {
      const projects = await this.projectRepo.findAllByOrganization(
        organizationId,
        userId,
        hasGlobalAccess,
        includeArchived,
      );

      if (projects.length === 0) return [];

      const projectIds = projects.map((p) => p.id);
      const activities =
        await this.activityService.getLatestActivityByProjectIds(projectIds);

      const activityMap = activities.reduce((acc: any, curr: any) => {
        acc[curr.projectId] = curr.lastActivity;
        return acc;
      }, {});

      const seventyTwoHoursAgo = new Date();
      seventyTwoHoursAgo.setHours(seventyTwoHoursAgo.getHours() - 72);

      return projects.map((p) => {
        const lastActivity = activityMap[p.id];
        const pulse =
          lastActivity && new Date(lastActivity) > seventyTwoHoursAgo
            ? 'HEALTHY'
            : 'STAGNANT';
        return { ...p, pulse, lastActivityAt: lastActivity };
      });
    }, 'ProjectService.getProjects');

  getProjectById = (
    id: string,
    organizationId: string,
    userId?: string,
    hasGlobalAccess = false,
  ) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.findById(
        id,
        organizationId,
        userId,
        hasGlobalAccess,
      );
      if (!project) {
        throw new AppError('Project not found', 404);
      }

      const activities =
        await this.activityService.getLatestActivityByProjectIds([id]);
      const lastActivity = activities[0]?.lastActivity;

      const seventyTwoHoursAgo = new Date();
      seventyTwoHoursAgo.setHours(seventyTwoHoursAgo.getHours() - 72);

      const pulse =
        lastActivity && new Date(lastActivity) > seventyTwoHoursAgo
          ? 'HEALTHY'
          : 'STAGNANT';

      return { ...project, pulse, lastActivityAt: lastActivity };
    }, 'ProjectService.getProjectById');

  createProject = (
    data: Partial<Project> & {
      name: string;
      organizationId: string;
      createdBy: string;
    },
  ) =>
    this.safeExecute(async () => {
      const { AppDataSource } = await import('../../../config/data-source.js');
      const { Plan } = await import('../../organization/entities/plan.entity.js');

      const sub = await AppDataSource.getRepository('subscriptions').findOne({
        where: { organizationId: data.organizationId },
      });
      const planName =
        (sub as any)?.status === 'ACTIVE' || (sub as any)?.status === 'TRIALING'
          ? (sub as any).plan
          : 'FREE';

      const planRepo = AppDataSource.getRepository(Plan);
      let planDetails = await planRepo.findOne({ where: { name: planName } });
      if (!planDetails && planName === 'BASIC') {
        planDetails = await planRepo.findOne({ where: { name: 'STARTER' } });
      }

      const limit = planDetails?.includedProjects ?? 3;

      if (limit < 999999) {
        const currentCount = await AppDataSource.getRepository(
          'projects',
        ).count({
          where: { organizationId: data.organizationId, isArchived: false },
        });
        if (currentCount >= limit) {
          throw new AppError(
            `Project limit reached for ${planName} plan (${limit} projects max). Please upgrade to create more projects.`,
            403,
          );
        }
      }

      const project = await this.projectRepo.create({
        ...data,
        status: data.status || ProjectStatus.PLANNED,
      });
      this.logger.info(
        `Project created: ${project.id} in org: ${data.organizationId}`,
      );

      // Seed default workflow statuses for the new project
      const { WorkflowStatusService } = await import('./workflow-status.service.js');
      await new WorkflowStatusService().seedDefaults(project.id, data.organizationId);

      await this.activityService.log({
        organizationId: data.organizationId,
        userId: data.createdBy,
        action: 'PROJECT_CREATED',
        resourceType: 'PROJECT',
        resourceId: project.id,
        metadata: { name: project.name },
      });

      // Fix #6: Invalidate project count cache
      await UsageCacheService.invalidateProjects(data.organizationId);

      return project;
    }, 'ProjectService.createProject');

  updateProject = (id: string, organizationId: string, data: any) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.update(id, organizationId, data);
      if (!project) {
        throw new AppError('Project not found', 404);
      }

      await this.activityService.log({
        organizationId,
        action: 'PROJECT_UPDATED',
        resourceType: 'PROJECT',
        resourceId: id,
        metadata: data,
      });

      return project;
    }, 'ProjectService.updateProject');

  deleteProject = (id: string, organizationId: string) =>
    this.safeExecute(async () => {
      const success = await this.projectRepo.delete(id, organizationId);
      if (!success) {
        throw new AppError('Project not found', 404);
      }
      // Fix #6: Invalidate project count cache
      await UsageCacheService.invalidateProjects(organizationId);
    }, 'ProjectService.deleteProject');

  archiveProject = (id: string, organizationId: string, userId: string) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.update(id, organizationId, {
        isArchived: true,
        archivedAt: new Date(),
      });
      if (!project) {
        throw new AppError('Project not found', 404);
      }

      await this.activityService.log({
        organizationId,
        userId,
        action: 'PROJECT_ARCHIVED',
        resourceType: 'PROJECT',
        resourceId: id,
        metadata: { name: project.name },
      });

      // Fix #6: Invalidate project count cache
      await UsageCacheService.invalidateProjects(organizationId);

      return project;
    }, 'ProjectService.archiveProject');

  unarchiveProject = (id: string, organizationId: string, userId: string) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.update(id, organizationId, {
        isArchived: false,
        archivedAt: undefined,
      });
      if (!project) {
        throw new AppError('Project not found', 404);
      }

      await this.activityService.log({
        organizationId,
        userId,
        action: 'PROJECT_RESTORED',
        resourceType: 'PROJECT',
        resourceId: id,
        metadata: { name: project.name },
      });

      // Fix #6: Invalidate project count cache
      await UsageCacheService.invalidateProjects(organizationId);

      return project;
    }, 'ProjectService.unarchiveProject');

  getPublicProjects = (slug: string) =>
    this.safeExecute(async () => {
      return this.projectRepo.findAllByOrganizationSlug(slug);
    }, 'ProjectService.getPublicProjects');

  getPublicProjectById = (slug: string, id: string) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.findBySlugAndId(slug, id);
      if (!project) throw new AppError('Project not found', 404);
      return project;
    }, 'ProjectService.getPublicProjectById');
}
