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
    data: {
      name: string;
      viewType: string;
      filters: Record<string, unknown>;
      isDefault?: boolean;
      isPublic?: boolean;
      sharedWith?: string[];
    },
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
        isPublic: data.isPublic ?? false,
        sharedWith: data.sharedWith ?? [],
      } as any);
      return this.repo.save(savedView);
    }, 'SavedViewService.create');
  }

  async update(
    id: string,
    userId: string,
    organizationId: string,
    data: {
      name?: string;
      filters?: Record<string, unknown>;
      isPublic?: boolean;
      sharedWith?: string[];
    },
  ) {
    return this.safeExecute(async () => {
      const view = await this.repo.findOne({ where: { id, organizationId } });
      if (!view) throw new AppError('Saved view not found', 404);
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
      if (view.userId !== userId)
        throw new AppError('You cannot delete this view', 403);
      await this.repo.remove(view);
      return { success: true };
    }, 'SavedViewService.delete');
  }
}
