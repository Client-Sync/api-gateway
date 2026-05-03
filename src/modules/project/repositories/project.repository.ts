import { Project } from '../entities/project.entity.js';
import { AppDataSource } from '../../../config/data-source.js';

export class ProjectRepository {
  private repo = AppDataSource.getRepository(Project);

  findAllByOrganization = async (organizationId: string) => {
    return this.repo.find({
      where: { organizationId },
      order: { createdAt: 'DESC' },
    });
  };

  findAllByOrganizationSlug = async (slug: string) => {
    return this.repo.find({
      where: { organization: { slug } },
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

  findById = async (id: string, organizationId: string) => {
    return this.repo.findOne({
      where: { id, organizationId },
    });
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
    return this.findById(id, organizationId);
  };

  delete = async (id: string, organizationId: string) => {
    const result = await this.repo.softDelete({ id, organizationId });
    return result.affected ? result.affected > 0 : false;
  };
}
