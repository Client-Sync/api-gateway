import { AppDataSource } from '../../../config/data-source.js';
import {
  WorkflowStatus,
  StatusCategory,
} from '../entities/workflow-status.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { Logger } from '../../../common/logger/logger.js';

const DEFAULT_STATUSES: {
  name: string;
  category: StatusCategory;
  color: string;
  sortOrder: number;
}[] = [
  { name: 'To Do', category: 'TODO', color: '#94a3b8', sortOrder: 0 },
  {
    name: 'In Progress',
    category: 'IN_PROGRESS',
    color: '#3b82f6',
    sortOrder: 1,
  },
  {
    name: 'In Review',
    category: 'IN_PROGRESS',
    color: '#f59e0b',
    sortOrder: 2,
  },
  { name: 'Done', category: 'DONE', color: '#22c55e', sortOrder: 3 },
  { name: 'Cancelled', category: 'CANCELLED', color: '#ef4444', sortOrder: 4 },
];

export class WorkflowStatusService {
  private repo = AppDataSource.getRepository(WorkflowStatus);

  async seedDefaults(
    projectId: string,
    organizationId: string,
  ): Promise<WorkflowStatus[]> {
    const existing = await this.repo.find({ where: { projectId } });
    if (existing.length > 0) return existing;

    const statuses = DEFAULT_STATUSES.map((s, i) =>
      this.repo.create({
        ...s,
        projectId,
        organizationId,
        isDefault: i === 0,
      }),
    );

    return this.repo.save(statuses);
  }

  async listByProject(projectId: string): Promise<WorkflowStatus[]> {
    return this.repo.find({
      where: { projectId },
      order: { sortOrder: 'ASC' },
    });
  }

  async create(
    projectId: string,
    organizationId: string,
    data: {
      name: string;
      category: StatusCategory;
      color?: string;
      sortOrder?: number;
    },
  ): Promise<WorkflowStatus> {
    const maxOrder = await this.repo
      .createQueryBuilder('ws')
      .select('MAX(ws.sort_order)', 'max')
      .where('ws.project_id = :projectId', { projectId })
      .getRawOne();

    const status = this.repo.create({
      name: data.name,
      category: data.category,
      color: data.color || '#6366f1',
      sortOrder: data.sortOrder ?? (maxOrder?.max || 0) + 1,
      projectId,
      organizationId,
    });

    return this.repo.save(status);
  }

  async update(
    id: string,
    organizationId: string,
    data: Partial<{
      name: string;
      category: StatusCategory;
      color: string;
      sortOrder: number;
    }>,
  ): Promise<WorkflowStatus> {
    const status = await this.repo.findOne({ where: { id, organizationId } });
    if (!status) throw new AppError('Workflow status not found', 404);

    Object.assign(status, data);
    return this.repo.save(status);
  }

  async delete(id: string, organizationId: string): Promise<void> {
    const status = await this.repo.findOne({ where: { id, organizationId } });
    if (!status) throw new AppError('Workflow status not found', 404);
    if (status.isDefault)
      throw new AppError('Cannot delete the default status', 400);

    await this.repo.remove(status);
  }

  async reorder(projectId: string, statusIds: string[]): Promise<void> {
    for (let i = 0; i < statusIds.length; i++) {
      await this.repo.update(statusIds[i], { sortOrder: i });
    }
  }
}
