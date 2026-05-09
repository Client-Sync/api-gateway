import { AppDataSource } from '../../../config/data-source.js';
import {
  ProjectMember,
  ProjectRole,
} from '../entities/project-member.entity.js';

export class ProjectMemberRepository {
  private repo = AppDataSource.getRepository(ProjectMember);

  findByProject = async (projectId: string) => {
    return this.repo.find({
      where: { projectId },
      relations: ['user'],
    });
  };

  findByProjectAndUser = async (projectId: string, userId: string) => {
    return this.repo.findOne({
      where: { projectId, userId },
    });
  };

  upsert = async (projectId: string, userId: string, role: ProjectRole) => {
    const existing = await this.findByProjectAndUser(projectId, userId);
    if (existing) {
      existing.role = role;
      return this.repo.save(existing);
    }
    const member = this.repo.create({ projectId, userId, role });
    return this.repo.save(member);
  };

  remove = async (projectId: string, userId: string) => {
    const member = await this.findByProjectAndUser(projectId, userId);
    if (!member) return false;
    await this.repo.remove(member);
    return true;
  };
}
