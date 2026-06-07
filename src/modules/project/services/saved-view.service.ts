import { AppDataSource } from '../../../config/data-source.js';
import { SavedView } from '../entities/saved-view.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';

export class SavedViewService extends BaseService {
  private repo = AppDataSource.getRepository(SavedView);

  async listByProject(
    projectId: string,
    userId: string,
    organizationId: string,
  ) {
    // Return: own views + org-public views + views shared directly with this user
    const all = await this.repo.find({
      where: { projectId, organizationId },
      order: { isDefault: 'DESC', createdAt: 'ASC' },
    });

    return all.filter(
      (v) =>
        v.userId === userId || v.isPublic || v.sharedWith?.includes(userId),
    );
  }

  async create(
    projectId: string,
    userId: string,
    organizationId: string,
    data: any,
  ) {
    return this.safeExecute(async () => {
      if (data.isDefault) {
        // Unset default for this user's views in this project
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
        isPublic: data.isPublic ?? false,
        sharedWith: data.sharedWith ?? [],
      });
      return this.repo.save(savedView);
    }, 'SavedViewService.create');
  }

  async update(
    id: string,
    userId: string,
    organizationId: string,
    data: {
      name?: string;
      filters?: any;
      isPublic?: boolean;
      sharedWith?: string[];
    },
  ) {
    return this.safeExecute(async () => {
      const view = await this.repo.findOne({ where: { id, organizationId } });
      if (!view) throw new AppError('Saved view not found', 404);
      // Only owner can edit
      if (view.userId !== userId)
        throw new AppError('You cannot edit this view', 403);
      Object.assign(view, data);
      return this.repo.save(view);
    }, 'SavedViewService.update');
  }

  async delete(id: string, userId: string, organizationId: string) {
    return this.safeExecute(async () => {
      const view = await this.repo.findOne({ where: { id, organizationId } });
      if (!view) throw new AppError('Saved view not found', 404);
      // Only owner can delete
      if (view.userId !== userId)
        throw new AppError('You cannot delete this view', 403);
      await this.repo.remove(view);
      return { success: true };
    }, 'SavedViewService.delete');
  }
}
