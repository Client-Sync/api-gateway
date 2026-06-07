import { AppDataSource } from '../../../config/data-source.js';
import { Label } from '../entities/label.entity.js';
import { TaskLabel } from '../entities/task-label.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { IsNull } from 'typeorm';

export class LabelService extends BaseService {
  private labelRepo = AppDataSource.getRepository(Label);
  private taskLabelRepo = AppDataSource.getRepository(TaskLabel);

  async listByProject(projectId: string, organizationId: string) {
    return this.labelRepo.find({
      where: [
        { projectId, organizationId },
        { projectId: IsNull(), organizationId },
      ],
      order: { name: 'ASC' },
    });
  }

  async create(data: {
    name: string;
    color: string;
    projectId?: string;
    organizationId: string;
  }) {
    return this.safeExecute(async () => {
      const label = this.labelRepo.create(data);
      return this.labelRepo.save(label);
    }, 'LabelService.create');
  }

  async update(
    id: string,
    organizationId: string,
    data: { name?: string; color?: string },
  ) {
    return this.safeExecute(async () => {
      const label = await this.labelRepo.findOne({
        where: { id, organizationId },
      });
      if (!label) throw new Error('Label not found');
      await this.labelRepo.update({ id, organizationId }, data);
      return this.labelRepo.findOne({ where: { id } });
    }, 'LabelService.update');
  }

  async delete(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      const label = await this.labelRepo.findOne({
        where: { id, organizationId },
      });
      if (!label) throw new Error('Label not found');
      await this.labelRepo.delete({ id, organizationId });
      return true;
    }, 'LabelService.delete');
  }

  async listByTask(taskId: string, organizationId: string) {
    const taskLabels = await this.taskLabelRepo.find({
      where: { taskId },
      relations: {
        label: true,
      } as any,
    });
    // Filter by org
    return taskLabels
      .filter((tl) => tl.label?.organizationId === organizationId)
      .map((tl) => tl.label);
  }

  async addToTask(taskId: string, labelId: string, organizationId: string) {
    return this.safeExecute(async () => {
      const label = await this.labelRepo.findOne({
        where: { id: labelId, organizationId },
      });
      if (!label) throw new Error('Label not found');

      const existing = await this.taskLabelRepo.findOne({
        where: { taskId, labelId },
      });
      if (existing) return existing;

      const taskLabel = this.taskLabelRepo.create({ taskId, labelId });
      return this.taskLabelRepo.save(taskLabel);
    }, 'LabelService.addToTask');
  }

  async removeFromTask(
    taskId: string,
    labelId: string,
    organizationId: string,
  ) {
    return this.safeExecute(async () => {
      const label = await this.labelRepo.findOne({
        where: { id: labelId, organizationId },
      });
      if (!label) throw new Error('Label not found');
      await this.taskLabelRepo.delete({ taskId, labelId });
      return true;
    }, 'LabelService.removeFromTask');
  }
}
