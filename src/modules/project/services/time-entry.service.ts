import { AppDataSource } from '../../../config/data-source.js';
import { TimeEntry } from '../entities/time-entry.entity.js';
import { Task } from '../entities/task.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { format } from 'date-fns';

export class TimeEntryService extends BaseService {
  private repo = AppDataSource.getRepository(TimeEntry);
  private taskRepo = AppDataSource.getRepository(Task);

  private async recalcLoggedHours(taskId: string) {
    const result = await this.repo
      .createQueryBuilder('te')
      .select('SUM(te.hours)', 'total')
      .where('te.taskId = :taskId', { taskId })
      .getRawOne();
    const total = parseFloat(result?.total || '0');
    await this.taskRepo.update({ id: taskId }, { loggedHours: total });
    return total;
  }

  async listByTask(taskId: string, organizationId: string) {
    return this.repo.find({
      where: { taskId, organizationId },
      relations: {
        user: true,
      } as any,
      order: { date: 'DESC', createdAt: 'DESC' },
    });
  }

  async create(data: {
    taskId: string;
    userId: string;
    hours: number;
    description?: string;
    date?: string;
    organizationId: string;
  }) {
    return this.safeExecute(async () => {
      const entry = this.repo.create({
        ...data,
        date: data.date || format(new Date(), 'yyyy-MM-dd'),
      });
      const saved = await this.repo.save(entry);
      await this.recalcLoggedHours(data.taskId);
      return saved;
    }, 'TimeEntryService.create');
  }

  async startTimer(taskId: string, userId: string, organizationId: string) {
    return this.safeExecute(async () => {
      const running = await this.repo.findOne({
        where: { taskId, userId, organizationId },
        order: { createdAt: 'DESC' },
      });
      if (running?.startedAt && !running.stoppedAt) {
        throw new Error(
          'A timer is already running for this task. Stop it first.',
        );
      }

      const entry = this.repo.create({
        taskId,
        userId,
        organizationId,
        hours: 0,
        date: format(new Date(), 'yyyy-MM-dd'),
        startedAt: new Date(),
      });
      return this.repo.save(entry);
    }, 'TimeEntryService.startTimer');
  }

  async stopTimer(taskId: string, userId: string, organizationId: string) {
    return this.safeExecute(async () => {
      const running = await this.repo
        .createQueryBuilder('te')
        .where('te.taskId = :taskId', { taskId })
        .andWhere('te.userId = :userId', { userId })
        .andWhere('te.organizationId = :organizationId', { organizationId })
        .andWhere('te.startedAt IS NOT NULL')
        .andWhere('te.stoppedAt IS NULL')
        .orderBy('te.startedAt', 'DESC')
        .getOne();

      if (!running) throw new Error('No running timer found for this task');

      const stoppedAt = new Date();
      const diffMs = stoppedAt.getTime() - running.startedAt!.getTime();
      const hours = parseFloat((diffMs / (1000 * 60 * 60)).toFixed(2));

      await this.repo.update({ id: running.id }, { stoppedAt, hours });
      await this.recalcLoggedHours(taskId);

      return this.repo.findOne({
        where: { id: running.id },
        relations: {
          user: true,
        } as any,
      });
    }, 'TimeEntryService.stopTimer');
  }

  async delete(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      const entry = await this.repo.findOne({ where: { id, organizationId } });
      if (!entry) throw new Error('Time entry not found');
      const taskId = entry.taskId;
      await this.repo.delete({ id, organizationId });
      await this.recalcLoggedHours(taskId);
      return true;
    }, 'TimeEntryService.delete');
  }

  async getActiveTimer(userId: string, organizationId: string) {
    return this.repo
      .createQueryBuilder('te')
      .leftJoinAndSelect('te.task', 'task')
      .where('te.userId = :userId', { userId })
      .andWhere('te.organizationId = :organizationId', { organizationId })
      .andWhere('te.startedAt IS NOT NULL')
      .andWhere('te.stoppedAt IS NULL')
      .orderBy('te.startedAt', 'DESC')
      .getOne();
  }
}
