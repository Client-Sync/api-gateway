import { AppDataSource } from '../../../config/data-source.js';
import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { ProjectMemberRepository } from '../repositories/project-member.repository.js';
import { ProjectRepository } from '../repositories/project.repository.js';
import {
  ProjectMember,
  ProjectRole,
} from '../entities/project-member.entity.js';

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

  updateMemberRole = (
    projectId: string,
    memberId: string,
    orgId: string,
    newRole: string,
  ) =>
    this.safeExecute(async () => {
      const repo = AppDataSource.getRepository(ProjectMember);
      const member = await repo.findOne({
        where: { id: memberId, projectId, organizationId: orgId },
      });
      if (!member) throw new AppError('Member not found', 404);
      member.role = newRole as ProjectRole;
      return repo.save(member);
    }, 'ProjectMemberService.updateMemberRole');

  leaveProject = (projectId: string, orgId: string, userId: string) =>
    this.safeExecute(async () => {
      const repo = AppDataSource.getRepository(ProjectMember);
      const member = await repo.findOne({
        where: { projectId, organizationId: orgId, userId },
      });
      if (!member) throw new AppError('Member not found', 404);

      const adminCount = await repo.count({
        where: {
          projectId,
          organizationId: orgId,
          role: ProjectRole.PROJECT_ADMIN,
        },
      });

      if (member.role === ProjectRole.PROJECT_ADMIN && adminCount <= 1) {
        throw new AppError(
          'You are the only project admin. Transfer ownership before leaving.',
          400,
        );
      }

      await repo.remove(member);
      return { success: true };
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
