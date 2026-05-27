import { AppDataSource } from '../../../config/data-source.js';
import { SavedView } from '../entities/saved-view.entity.js';
import { BaseService } from '../../../common/base/base.service.js';

export class SavedViewService extends BaseService {
  private repo = AppDataSource.getRepository(SavedView);

  async listByProject(
    projectId: string,
    userId: string,
    organizationId: string,
  ) {
    return this.repo.find({
      where: [
        { projectId, userId, organizationId },
        { projectId, isDefault: true, organizationId },
      ],
      order: { createdAt: 'ASC' },
    });
  }

  async create(
    projectId: string,
    userId: string,
    organizationId: string,
    data: any,
  ) {
    return this.safeExecute(async () => {
      if (data.isDefault) {
        await this.repo.update(
          { projectId, userId, organizationId },
          { isDefault: false },
        );
      }
      const savedView = this.repo.create({
        ...data,
        projectId,
        userId,
        organizationId,
      });
      return this.repo.save(savedView);
    }, 'SavedViewService.create');
  }

  async delete(
    id: string,
    projectId: string,
    userId: string,
    organizationId: string,
  ) {
    return this.safeExecute(async () => {
      const view = await this.repo.findOne({
        where: { id, projectId, userId, organizationId },
      });
      if (!view) throw new Error('Saved view not found');
      await this.repo.remove(view);
      return { success: true };
    }, 'SavedViewService.delete');
  }
}
