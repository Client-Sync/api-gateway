import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { ProjectRepository } from '../repositories/project.repository.js';
import { ProjectStatus } from '../entities/project.entity.js';
import { ActivityService } from '../../activity/services/activity.service.js';

export class ProjectService extends BaseService {
  constructor(
    private readonly projectRepo = new ProjectRepository(),
    private readonly activityService = new ActivityService(),
  ) {
    super();
  }

  getProjects = (organizationId: string) =>
    this.safeExecute(async () => {
      return this.projectRepo.findAllByOrganization(organizationId);
    }, 'ProjectService.getProjects');

  getProjectById = (id: string, organizationId: string) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.findById(id, organizationId);
      if (!project) {
        throw new AppError('Project not found', 404);
      }
      return project;
    }, 'ProjectService.getProjectById');

  createProject = (data: {
    name: string;
    description?: string;
    organizationId: string;
    createdBy: string;
  }) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.create({
        ...data,
        status: ProjectStatus.PLANNED,
      });
      this.logger.info(
        `Project created: ${project.id} in org: ${data.organizationId}`,
      );

      await this.activityService.log({
        organizationId: data.organizationId,
        userId: data.createdBy,
        action: 'PROJECT_CREATED',
        resourceType: 'PROJECT',
        resourceId: project.id,
        metadata: { name: project.name },
      });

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
    }, 'ProjectService.deleteProject');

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
