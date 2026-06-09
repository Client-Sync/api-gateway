import { AppDataSource } from '../../../config/data-source.js';
import { ChecklistItem } from '../entities/checklist-item.entity.js';
import { BaseService } from '../../../common/base/base.service.js';

export class ChecklistService extends BaseService {
  private repo = AppDataSource.getRepository(ChecklistItem);

  async listByTask(taskId: string, organizationId: string) {
    return this.repo.find({
      where: { taskId, organizationId },
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });
  }

  async create(
    taskId: string,
    organizationId: string,
    data: { content: string; sortOrder?: number },
  ) {
    return this.safeExecute(async () => {
      const maxSortQuery = await this.repo
        .createQueryBuilder('item')
        .select('MAX(item.sort_order)', 'maxSort')
        .where('item.task_id = :taskId', { taskId })
        .getRawOne();
      const sortOrder = (parseInt(maxSortQuery?.maxSort, 10) || 0) + 10;

      const item = this.repo.create({
        ...data,
        taskId,
        organizationId,
        sortOrder,
      });
      return this.repo.save(item);
    }, 'ChecklistService.create');
  }

  async update(
    id: string,
    taskId: string,
    organizationId: string,
    data: Partial<{ content: string; isCompleted: boolean; sortOrder: number }>,
  ) {
    return this.safeExecute(async () => {
      const item = await this.repo.findOne({
        where: { id, taskId, organizationId },
      });
      if (!item) throw new Error('Checklist item not found');
      Object.assign(item, data);
      return this.repo.save(item);
    }, 'ChecklistService.update');
  }

  async delete(id: string, taskId: string, organizationId: string) {
    return this.safeExecute(async () => {
      const item = await this.repo.findOne({
        where: { id, taskId, organizationId },
      });
      if (!item) throw new Error('Checklist item not found');
      await this.repo.remove(item);
      return { success: true };
    }, 'ChecklistService.delete');
  }
}
