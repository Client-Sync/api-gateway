import { AppDataSource } from '../../../config/data-source.js';
import { Automation } from '../entities/automation.entity.js';
import {
  AutomationRun,
  AutomationRunStatus,
} from '../entities/automation-run.entity.js';
import { Task, TaskStatus, TaskPriority } from '../entities/task.entity.js';
import { TaskHistory } from '../entities/task-history.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { automationQueue } from '../../../config/queue.js';

export class AutomationService extends BaseService {
  private automationRepo = AppDataSource.getRepository(Automation);
  private automationRunRepo = AppDataSource.getRepository(AutomationRun);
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
   * Enqueue an automation run — called from the task service, returns immediately.
   * The actual execution happens in the automation BullMQ worker.
   */
  async enqueueAutomations(
    triggerType: string,
    task: Task,
    oldTask: Task | null,
    organizationId: string,
    actorUserId?: string,
  ): Promise<void> {
    await automationQueue.add(
      'run',
      {
        triggerType,
        taskId: task.id,
        organizationId,
        actorUserId,
        oldTaskSnapshot: oldTask
          ? {
              status: oldTask.status,
              priority: oldTask.priority,
              assigneeId: oldTask.assigneeId,
            }
          : null,
      },
      {
        attempts: 3,
        backoff: { type: 'exponential', delay: 2000 },
        removeOnComplete: { age: 60 * 60 * 24 * 7 }, // keep 7 days
        removeOnFail: { age: 60 * 60 * 24 * 30 }, // keep 30 days
      },
    );
  }

  /**
   * Called by the BullMQ worker — re-fetches the task from DB to avoid stale closures.
   */
  async runAutomationsById(
    triggerType: string,
    taskId: string,
    organizationId: string,
    actorUserId?: string,
    oldTaskSnapshot?: {
      status?: string;
      priority?: string;
      assigneeId?: string;
    } | null,
  ): Promise<void> {
    const task = await this.taskRepo.findOne({
      where: { id: taskId, organizationId },
    });
    if (!task) return; // Task deleted between enqueue and execution

    const oldTask = oldTaskSnapshot ? (oldTaskSnapshot as any) : null;
    await this.runAutomations(
      triggerType,
      task,
      oldTask,
      organizationId,
      actorUserId,
    );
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

      for (const auto of automations) {
        if (auto.triggerType !== triggerType) continue;

        const config = auto.triggerConfig || {};
        let isTriggered = false;

        // ── Trigger evaluation ─────────────────────────────────────────
        if (triggerType === 'STATUS_CHANGED') {
          const targetStatus = config.status;
          if (
            targetStatus &&
            task.status === targetStatus &&
            oldTask?.status !== task.status
          ) {
            isTriggered = true;
          }
        } else if (triggerType === 'ASSIGNEE_CHANGED') {
          if (!oldTask || oldTask.assigneeId !== task.assigneeId)
            isTriggered = true;
        } else if (triggerType === 'PRIORITY_CHANGED') {
          const targetPriority = config.priority;
          if (
            targetPriority &&
            task.priority === targetPriority &&
            oldTask?.priority !== task.priority
          ) {
            isTriggered = true;
          }
        } else if (triggerType === 'TASK_CREATED') {
          // No condition needed — fires on every new task
          isTriggered = !oldTask;
        } else if (triggerType === 'DUE_DATE_APPROACHING') {
          // config.daysBeforeDue: number (default 1)
          if (task.dueDate) {
            const daysLeft = Math.ceil(
              (new Date(task.dueDate).getTime() - Date.now()) /
                (1000 * 60 * 60 * 24),
            );
            const threshold = config.daysBeforeDue ?? 1;
            isTriggered = daysLeft >= 0 && daysLeft <= threshold;
          }
        } else if (triggerType === 'TASK_TYPE_CHANGED') {
          if (oldTask && oldTask.taskType !== task.taskType) {
            isTriggered = !config.taskType || task.taskType === config.taskType;
          }
        }

        if (!isTriggered) continue;

        // ── Action execution ───────────────────────────────────────────
        await AppDataSource.transaction(async (em) => {
          const actionConfig = auto.actionConfig || {};
          const actionType = auto.actionType;
          const changes: Record<string, { from: any; to: any }> = {};
          let runStatus = AutomationRunStatus.SUCCESS;
          let runError: string | undefined;

          try {
            if (actionType === 'UPDATE_STATUS' && actionConfig.status) {
              const oldVal = task.status;
              const newVal = actionConfig.status as TaskStatus;
              if (oldVal !== newVal) {
                changes.status = { from: oldVal, to: newVal };
                await em.update(Task, { id: task.id }, { status: newVal });
                task.status = newVal;
                await em.save(
                  TaskHistory,
                  em.create(TaskHistory, {
                    taskId: task.id,
                    userId: actorUserId,
                    field: 'status',
                    oldValue: oldVal,
                    newValue: newVal,
                    organizationId,
                  }),
                );
              }
            } else if (
              actionType === 'UPDATE_PRIORITY' &&
              actionConfig.priority
            ) {
              const oldVal = task.priority;
              const newVal = actionConfig.priority as TaskPriority;
              if (oldVal !== newVal) {
                changes.priority = { from: oldVal, to: newVal };
                await em.update(Task, { id: task.id }, { priority: newVal });
                task.priority = newVal;
                await em.save(
                  TaskHistory,
                  em.create(TaskHistory, {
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
                changes.assigneeId = { from: oldVal, to: newVal };
                await em.update(Task, { id: task.id }, { assigneeId: newVal });
                task.assigneeId = newVal;
                await em.save(
                  TaskHistory,
                  em.create(TaskHistory, {
                    taskId: task.id,
                    userId: actorUserId,
                    field: 'assigneeId',
                    oldValue: oldVal,
                    newValue: newVal,
                    organizationId,
                  }),
                );
              }
            } else if (actionType === 'SEND_NOTIFICATION') {
              // config: { userId?: string, message?: string }
              const targetUserId =
                actionConfig.userId || task.assigneeId || actorUserId;
              if (targetUserId) {
                const { NotificationService } =
                  await import('../../activity/services/notification.service.js');
                const { NotificationType } =
                  await import('../../activity/entities/notification.entity.js');
                await new NotificationService().create({
                  userId: targetUserId,
                  organizationId,
                  type: NotificationType.SYSTEM,
                  message:
                    actionConfig.message ||
                    `Automation triggered on task: ${task.name}`,
                  actionUrl: `/dashboard/projects/${task.projectId}?task=${task.id}`,
                });
              }
            } else if (actionType === 'SEND_WEBHOOK' && actionConfig.url) {
              // Fire-and-forget outgoing webhook
              const axios = (await import('axios')).default;
              await axios.post(
                actionConfig.url,
                {
                  event: triggerType,
                  task: {
                    id: task.id,
                    name: task.name,
                    status: task.status,
                    priority: task.priority,
                  },
                  organizationId,
                  timestamp: new Date().toISOString(),
                },
                {
                  timeout: 5000,
                  headers: { 'Content-Type': 'application/json' },
                },
              );
            }
          } catch (err: any) {
            runStatus = AutomationRunStatus.FAILED;
            runError = err?.message || 'Unknown error';
          }

          await em.save(
            AutomationRun,
            em.create(AutomationRun, {
              automationId: auto.id,
              taskId: task.id,
              triggerType,
              actionType: auto.actionType,
              status: runStatus,
              error: runError,
              changesApplied: changes,
              organizationId,
            }),
          );
        });
      }

      return task;
    }, 'AutomationService.runAutomations');
  }
}
