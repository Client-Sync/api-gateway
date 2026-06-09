import { AppDataSource } from '../../../config/data-source.js';
import { TaskHistory } from '../entities/task-history.entity.js';
import { BaseService } from '../../../common/base/base.service.js';

export class TaskHistoryService extends BaseService {
  private repo = AppDataSource.getRepository(TaskHistory);

  async listByTask(taskId: string, organizationId: string) {
    return this.safeExecute(async () => {
      return this.repo.find({
        where: { taskId, organizationId },
        relations: {
          user: true,
        } as any,
        order: { createdAt: 'DESC' },
      });
    }, 'TaskHistoryService.listByTask');
  }

  async create(data: {
    taskId: string;
    userId?: string;
    field: string;
    oldValue?: string;
    newValue?: string;
    organizationId: string;
  }) {
    return this.safeExecute(async () => {
      const history = this.repo.create(data);
      return this.repo.save(history);
    }, 'TaskHistoryService.create');
  }
}
