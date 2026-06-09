import { AppDataSource } from '../../../config/data-source.js';
import {
  ProjectMember,
  ProjectRole,
} from '../entities/project-member.entity.js';

export class ProjectMemberRepository {
  private repo = AppDataSource.getRepository(ProjectMember);

  findByProject = async (projectId: string, organizationId: string) => {
    return this.repo.find({
      where: { projectId, organizationId },
      relations: {
        user: true,
      } as any,
    });
  };

  findByProjectAndUser = async (
    projectId: string,
    userId: string,
    organizationId: string,
  ) => {
    return this.repo.findOne({
      where: { projectId, userId, organizationId },
    });
  };

  upsert = async (
    projectId: string,
    userId: string,
    organizationId: string,
    role: ProjectRole,
  ) => {
    const existing = await this.findByProjectAndUser(
      projectId,
      userId,
      organizationId,
    );
    if (existing) {
      existing.role = role;
      return this.repo.save(existing);
    }
    const member = this.repo.create({
      projectId,
      userId,
      organizationId,
      role,
    });
    return this.repo.save(member);
  };

  remove = async (
    projectId: string,
    userId: string,
    organizationId: string,
  ) => {
    const member = await this.findByProjectAndUser(
      projectId,
      userId,
      organizationId,
    );
    if (!member) return false;
    await this.repo.remove(member);
    return true;
  };

  toggleStar = async (
    projectId: string,
    userId: string,
    organizationId: string,
  ) => {
    const member = await this.findByProjectAndUser(
      projectId,
      userId,
      organizationId,
    );
    if (!member) return null;
    member.isStarred = !member.isStarred;
    return this.repo.save(member);
  };
}
