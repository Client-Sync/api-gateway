import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { ProjectMemberRepository } from '../repositories/project-member.repository.js';
import { ProjectRepository } from '../repositories/project.repository.js';
import { ProjectRole } from '../entities/project-member.entity.js';

export class ProjectMemberService extends BaseService {
  constructor(
    private readonly memberRepo = new ProjectMemberRepository(),
    private readonly projectRepo = new ProjectRepository(),
  ) {
    super();
  }

  getMembers = (projectId: string, organizationId: string) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.findById(
        projectId,
        organizationId,
      );
      if (!project) throw new AppError('Project not found', 404);
      return this.memberRepo.findByProject(projectId, organizationId);
    }, 'ProjectMemberService.getMembers');

  addMember = (
    projectId: string,
    organizationId: string,
    userId: string,
    role: ProjectRole,
  ) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.findById(
        projectId,
        organizationId,
      );
      if (!project) throw new AppError('Project not found', 404);
      return this.memberRepo.upsert(projectId, userId, organizationId, role);
    }, 'ProjectMemberService.addMember');

  removeMember = (projectId: string, organizationId: string, userId: string) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.findById(
        projectId,
        organizationId,
      );
      if (!project) throw new AppError('Project not found', 404);
      const removed = await this.memberRepo.remove(
        projectId,
        userId,
        organizationId,
      );
      if (!removed) throw new AppError('Member not found in project', 404);
    }, 'ProjectMemberService.removeMember');

  leaveProject = (projectId: string, organizationId: string, userId: string) =>
    this.safeExecute(async () => {
      const project = await this.projectRepo.findById(
        projectId,
        organizationId,
      );
      if (!project) throw new AppError('Project not found', 404);
      if (project.createdBy === userId) {
        throw new AppError('Project creator cannot leave the project', 400);
      }
      const removed = await this.memberRepo.remove(
        projectId,
        userId,
        organizationId,
      );
      if (!removed)
        throw new AppError('You are not a member of this project', 404);
    }, 'ProjectMemberService.leaveProject');

  toggleStar = (projectId: string, organizationId: string, userId: string) =>
    this.safeExecute(async () => {
      const result = await this.memberRepo.toggleStar(
        projectId,
        userId,
        organizationId,
      );
      if (!result) throw new AppError('Member not found in project', 404);
      return result;
    }, 'ProjectMemberService.toggleStar');
}
