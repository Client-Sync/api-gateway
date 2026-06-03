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
        '(project.isPrivate = false OR project.id IN (SELECT pm.project_id FROM project_members pm WHERE pm.user_id = :userId AND pm.organization_id = :organizationId))',
        { userId, organizationId },
      );
    }

    return qb.getMany();
  };

  findAllByOrganizationSlug = async (slug: string) => {
    return this.repo.find({
      where: { organization: { slug }, isArchived: false, isPrivate: false },
      relations: {
        organization: true
      } as any,
      order: { createdAt: 'DESC' },
    });
  };

  findBySlugAndId = async (slug: string, id: string) => {
    return this.repo.findOne({
      where: { id, organization: { slug }, isPrivate: false },
      relations: {
        organization: true
      } as any,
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
        '(project.isPrivate = false OR project.id IN (SELECT pm.project_id FROM project_members pm WHERE pm.user_id = :userId AND pm.organization_id = :organizationId))',
        { userId, organizationId },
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
    return AppDataSource.transaction(async (manager) => {
      // Soft delete all related records
      const conditions = { projectId: id, organizationId };

      await Promise.all([
        manager.getRepository('tasks').softDelete(conditions),
        manager.getRepository('meetings').softDelete(conditions),
        manager.getRepository('project_files').softDelete(conditions),
        manager.getRepository('project_members').softDelete(conditions),
        manager.getRepository('comments').softDelete(conditions),
        manager.getRepository('invoices').softDelete(conditions),
      ]);

      const result = await manager
        .getRepository(Project)
        .softDelete({ id, organizationId });
      return result.affected ? result.affected > 0 : false;
    });
  };
}
