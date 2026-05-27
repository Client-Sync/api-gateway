import { AppDataSource } from '../../../config/data-source.js';
import { Automation } from '../entities/automation.entity.js';
import { Task, TaskStatus, TaskPriority } from '../entities/task.entity.js';
import { TaskHistory } from '../entities/task-history.entity.js';
import { BaseService } from '../../../common/base/base.service.js';

export class AutomationService extends BaseService {
  private automationRepo = AppDataSource.getRepository(Automation);
  private taskRepo = AppDataSource.getRepository(Task);
  private historyRepo = AppDataSource.getRepository(TaskHistory);

  async listByProject(projectId: string, organizationId: string) {
    return this.automationRepo.find({
      where: { projectId, organizationId },
      order: { createdAt: 'ASC' },
    });
  }

  async create(data: {
    name: string;
    triggerType: string;
    triggerConfig?: Record<string, any>;
    actionType: string;
    actionConfig?: Record<string, any>;
    isActive?: boolean;
    projectId: string;
    organizationId: string;
  }) {
    return this.safeExecute(async () => {
      const automation = this.automationRepo.create(data);
      return this.automationRepo.save(automation);
    }, 'AutomationService.create');
  }

  async update(
    id: string,
    organizationId: string,
    data: {
      name?: string;
      triggerType?: string;
      triggerConfig?: Record<string, any>;
      actionType?: string;
      actionConfig?: Record<string, any>;
      isActive?: boolean;
    },
  ) {
    return this.safeExecute(async () => {
      const automation = await this.automationRepo.findOne({
        where: { id, organizationId },
      });
      if (!automation) throw new Error('Automation not found');
      await this.automationRepo.update({ id, organizationId }, data);
      return this.automationRepo.findOne({ where: { id } });
    }, 'AutomationService.update');
  }

  async delete(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      const automation = await this.automationRepo.findOne({
        where: { id, organizationId },
      });
      if (!automation) throw new Error('Automation not found');
      await this.automationRepo.delete({ id, organizationId });
      return true;
    }, 'AutomationService.delete');
  }

  /**
   * Run automations triggered by a task update/creation.
   */
  async runAutomations(
    triggerType: string,
    task: Task,
    oldTask: Task | null,
    organizationId: string,
    actorUserId?: string,
  ): Promise<Task> {
    return this.safeExecute(async () => {
      const automations = await this.automationRepo.find({
        where: { projectId: task.projectId, organizationId, isActive: true },
      });

      let updated = false;

      for (const auto of automations) {
        if (auto.triggerType !== triggerType) continue;

        // Check trigger conditions
        let isTriggered = false;
        const config = auto.triggerConfig || {};

        if (triggerType === 'STATUS_CHANGED') {
          const targetStatus = config.status;
          if (targetStatus && task.status === targetStatus) {
            // Triggered if oldStatus is different or if there's no oldStatus (new task)
            if (oldTask?.status !== task.status) {
              isTriggered = true;
            }
          }
        } else if (triggerType === 'ASSIGNEE_CHANGED') {
          if (!oldTask || oldTask.assigneeId !== task.assigneeId) {
            isTriggered = true;
          }
        } else if (triggerType === 'PRIORITY_CHANGED') {
          const targetPriority = config.priority;
          if (targetPriority && task.priority === targetPriority) {
            if (oldTask?.priority !== task.priority) {
              isTriggered = true;
            }
          }
        }

        if (!isTriggered) continue;

        // Execute action
        const actionConfig = auto.actionConfig || {};
        const actionType = auto.actionType;

        if (actionType === 'UPDATE_STATUS' && actionConfig.status) {
          const oldVal = task.status;
          const newVal = actionConfig.status as TaskStatus;
          if (oldVal !== newVal) {
            task.status = newVal;
            updated = true;

            // Log history
            await this.historyRepo.save(
              this.historyRepo.create({
                taskId: task.id,
                userId: actorUserId,
                field: 'status',
                oldValue: oldVal,
                newValue: newVal,
                organizationId,
              }),
            );
          }
        } else if (actionType === 'UPDATE_PRIORITY' && actionConfig.priority) {
          const oldVal = task.priority;
          const newVal = actionConfig.priority as TaskPriority;
          if (oldVal !== newVal) {
            task.priority = newVal;
            updated = true;

            // Log history
            await this.historyRepo.save(
              this.historyRepo.create({
                taskId: task.id,
                userId: actorUserId,
                field: 'priority',
                oldValue: oldVal,
                newValue: newVal,
                organizationId,
              }),
            );
          }
        } else if (
          actionType === 'UPDATE_ASSIGNEE' &&
          actionConfig.assigneeId
        ) {
          const oldVal = task.assigneeId;
          const newVal = actionConfig.assigneeId;
          if (oldVal !== newVal) {
            task.assigneeId = newVal;
            updated = true;

            // Log history
            await this.historyRepo.save(
              this.historyRepo.create({
                taskId: task.id,
                userId: actorUserId,
                field: 'assigneeId',
                oldValue: oldVal,
                newValue: newVal,
                organizationId,
              }),
            );
          }
        }
      }

      if (updated) {
        return this.taskRepo.save(task);
      }

      return task;
    }, 'AutomationService.runAutomations');
  }
}
