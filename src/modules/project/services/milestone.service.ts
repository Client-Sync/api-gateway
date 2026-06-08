import { In } from 'typeorm';
import { AppDataSource } from '../../../config/data-source.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { BaseService } from '../../../common/base/base.service.js';
import { Milestone } from '../entities/milestone.entity.js';
import { Task, TaskStatus } from '../entities/task.entity.js';

export class MilestoneService extends BaseService {
  private milestoneRepo = AppDataSource.getRepository(Milestone);
  private taskRepo = AppDataSource.getRepository(Task);

  async list(projectId: string, orgId: string) {
    return this.safeExecute(async () => {
      const milestones = await this.milestoneRepo.find({
        where: { projectId, organizationId: orgId },
        order: { dueDate: 'ASC' },
      });

      const enriched = await Promise.all(
        milestones.map(async (milestone) => {
          if (milestone.linkedTaskIds && milestone.linkedTaskIds.length > 0) {
            const tasks = await this.taskRepo.find({
              where: { id: In(milestone.linkedTaskIds) },
            });
            const total = tasks.length;
            const done = tasks.filter(
              (t) => t.status === TaskStatus.DONE,
            ).length;
            milestone.completionPercentage =
              total > 0 ? Math.round((done / total) * 100) : 0;
          }
          return milestone;
        }),
      );

      return enriched;
    }, 'MilestoneService.list');
  }

  async create(data: {
    projectId: string;
    organizationId: string;
    name: string;
    description?: string;
    dueDate?: string;
    linkedTaskIds?: string[];
    createdBy: string;
  }) {
    return this.safeExecute(async () => {
      const milestone = this.milestoneRepo.create({
        projectId: data.projectId,
        organizationId: data.organizationId,
        name: data.name,
        description: data.description ?? null,
        dueDate: data.dueDate ? new Date(data.dueDate) : null,
        linkedTaskIds: data.linkedTaskIds ?? [],
        createdBy: data.createdBy,
      });
      return this.milestoneRepo.save(milestone);
    }, 'MilestoneService.create');
  }

  async update(
    id: string,
    orgId: string,
    data: Partial<{
      name: string;
      description: string;
      dueDate: string;
      status: string;
      linkedTaskIds: string[];
    }>,
  ) {
    return this.safeExecute(async () => {
      const milestone = await this.milestoneRepo.findOne({
        where: { id, organizationId: orgId },
      });
      if (!milestone) throw new AppError('Milestone not found', 404, true);

      if (data.name !== undefined) milestone.name = data.name;
      if (data.description !== undefined)
        milestone.description = data.description;
      if (data.dueDate !== undefined)
        milestone.dueDate = new Date(data.dueDate);
      if (data.status !== undefined) milestone.status = data.status;

      if (data.linkedTaskIds !== undefined) {
        milestone.linkedTaskIds = data.linkedTaskIds;
        const total = data.linkedTaskIds.length;
        if (total > 0) {
          const tasks = await this.taskRepo.find({
            where: { id: In(data.linkedTaskIds) },
          });
          const done = tasks.filter((t) => t.status === TaskStatus.DONE).length;
          milestone.completionPercentage = Math.round((done / total) * 100);
        } else {
          milestone.completionPercentage = 0;
        }
      }

      return this.milestoneRepo.save(milestone);
    }, 'MilestoneService.update');
  }

  async delete(id: string, orgId: string) {
    return this.safeExecute(async () => {
      const milestone = await this.milestoneRepo.findOne({
        where: { id, organizationId: orgId },
      });
      if (!milestone) throw new AppError('Milestone not found', 404, true);

      await this.milestoneRepo.remove(milestone);
      return { success: true };
    }, 'MilestoneService.delete');
  }
}
