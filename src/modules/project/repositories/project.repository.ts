import { Project } from '../entities/project.entity.js';
import { AppDataSource } from '../../../config/data-source.js';

export class ProjectRepository {
  private repo = AppDataSource.getRepository(Project);

  findAllByOrganization = async (
    organizationId: string,
    userId?: string,
    hasGlobalAccess = false,
    includeArchived = false,
  ) => {
    const qb = this.repo
      .createQueryBuilder('project')
      .where('project.organizationId = :organizationId', { organizationId })
      .orderBy('project.createdAt', 'DESC');

    if (!includeArchived) {
      qb.andWhere('project.isArchived = false');
    }

    if (userId && !hasGlobalAccess) {
      qb.andWhere(
        '(project.isPrivate = false OR project.id IN (SELECT pm.project_id FROM project_members pm WHERE pm.user_id = :userId))',
        { userId },
      );
    }

    return qb.getMany();
  };

  findAllByOrganizationSlug = async (slug: string) => {
    return this.repo.find({
      where: { organization: { slug }, isArchived: false },
      relations: ['organization'],
      order: { createdAt: 'DESC' },
    });
  };

  findBySlugAndId = async (slug: string, id: string) => {
    return this.repo.findOne({
      where: { id, organization: { slug } },
      relations: ['organization'],
    });
  };

  findById = async (
    id: string,
    organizationId: string,
    userId?: string,
    hasGlobalAccess = false,
  ) => {
    const qb = this.repo
      .createQueryBuilder('project')
      .where('project.id = :id', { id })
      .andWhere('project.organizationId = :organizationId', { organizationId });

    if (userId && !hasGlobalAccess) {
      qb.andWhere(
        '(project.isPrivate = false OR project.id IN (SELECT pm.project_id FROM project_members pm WHERE pm.user_id = :userId))',
        { userId },
      );
    }

    return qb.getOne();
  };

  create = async (data: Partial<Project>) => {
    const project = this.repo.create(data);
    return this.repo.save(project);
  };

  update = async (
    id: string,
    organizationId: string,
    data: Partial<Project>,
  ) => {
    await this.repo.update({ id, organizationId }, data);
    return this.repo.findOne({ where: { id, organizationId } });
  };

  delete = async (id: string, organizationId: string) => {
    const result = await this.repo.softDelete({ id, organizationId });
    return result.affected ? result.affected > 0 : false;
  };
}
