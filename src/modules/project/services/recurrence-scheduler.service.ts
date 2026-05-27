import { AppDataSource } from '../../../config/data-source.js';
import {
  TaskRecurrence,
  RecurrenceInterval,
} from '../entities/task-recurrence.entity.js';
import { Task } from '../entities/task.entity.js';
import { Logger } from '../../../common/logger/logger.js';
import { ChecklistItem } from '../entities/checklist-item.entity.js';

export class RecurrenceSchedulerService {
  private recurrenceRepo = AppDataSource.getRepository(TaskRecurrence);
  private taskRepo = AppDataSource.getRepository(Task);
  private checklistRepo = AppDataSource.getRepository(ChecklistItem);

  async processRecurrences() {
    try {
      Logger.info('[Recurrence] Checking active recurring tasks...');
      const now = new Date();

      const recurrences = await this.recurrenceRepo
        .createQueryBuilder('recurrence')
        .leftJoinAndSelect('recurrence.task', 'task')
        .where('recurrence.isActive = true')
        .andWhere('recurrence.nextRunAt <= :now', { now })
        .getMany();

      Logger.info(
        `[Recurrence] Found ${recurrences.length} pending task recurrences.`,
      );

      for (const rec of recurrences) {
        const sourceTask = rec.task;
        if (!sourceTask) continue;

        // Duplicate the task
        const newTask = this.taskRepo.create({
          name: sourceTask.name,
          description: sourceTask.description,
          status: 'TODO' as any,
          priority: sourceTask.priority,
          taskType: sourceTask.taskType,
          storyPoints: sourceTask.storyPoints,
          projectId: sourceTask.projectId,
          organizationId: sourceTask.organizationId,
          createdBy: sourceTask.createdBy,
          assigneeId: sourceTask.assigneeId,
          assigneeIds: sourceTask.assigneeIds,
          watcherIds: sourceTask.watcherIds,
          sortOrder: sourceTask.sortOrder + 1,
        });

        const savedTask = await this.taskRepo.save(newTask);

        // Copy checklist items if present
        const checklists = await this.checklistRepo.find({
          where: {
            taskId: sourceTask.id,
            organizationId: sourceTask.organizationId,
          },
        });

        for (const item of checklists) {
          const newCheck = this.checklistRepo.create({
            taskId: savedTask.id,
            content: item.content,
            isCompleted: false,
            sortOrder: item.sortOrder,
            organizationId: item.organizationId,
          });
          await this.checklistRepo.save(newCheck);
        }

        // Calculate next run date
        rec.nextRunAt = this.calculateNextRun(rec.nextRunAt, rec.interval);
        await this.recurrenceRepo.save(rec);

        Logger.info(
          `[Recurrence] Successfully duplicated task "${sourceTask.name}" to task "${savedTask.id}". Next run: ${rec.nextRunAt}`,
        );
      }
    } catch (err) {
      Logger.error('[Recurrence] Error processing recurrences:', err);
    }
  }

  private calculateNextRun(current: Date, interval: RecurrenceInterval): Date {
    const next = new Date(current.getTime());
    if (interval === RecurrenceInterval.DAILY) {
      next.setDate(next.getDate() + 1);
    } else if (interval === RecurrenceInterval.WEEKLY) {
      next.setDate(next.getDate() + 7);
    } else if (interval === RecurrenceInterval.MONTHLY) {
      next.setMonth(next.getMonth() + 1);
    }
    return next;
  }

  startScheduler() {
    // Process immediately after startup
    setTimeout(() => {
      this.processRecurrences();
    }, 15000);

    // Process every hour (3600000ms)
    setInterval(() => {
      this.processRecurrences();
    }, 3600000);

    Logger.info('[Recurrence] Scheduler successfully registered.');
  }
}
