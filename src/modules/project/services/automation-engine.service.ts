import { AppDataSource } from '../../../config/data-source.js';
import { Automation } from '../entities/automation.entity.js';
import { Task } from '../entities/task.entity.js';
import { TaskHistory } from '../entities/task-history.entity.js';
import { Logger } from '../../../common/logger/logger.js';
import { getIO } from '../../../config/socket.js';

export interface AutomationContext {
  projectId: string;
  organizationId: string;
  taskId: string;
  userId?: string;
  changes?: Record<string, { from: any; to: any }>;
  task?: Task;
}

export type AutomationTrigger =
  | 'TASK_CREATED'
  | 'STATUS_CHANGED'
  | 'ASSIGNEE_CHANGED'
  | 'PRIORITY_CHANGED'
  | 'TASK_COMPLETED'
  | 'DUE_DATE_APPROACHING';

export class AutomationEngineService {
  private automationRepo = AppDataSource.getRepository(Automation);
  private taskRepo = AppDataSource.getRepository(Task);
  private historyRepo = AppDataSource.getRepository(TaskHistory);

  /**
   * Run automations triggered by a task update/creation.
   * Signature matches the old AutomationService but invokes the complete Engine.
   */
  async runAutomations(
    triggerType: AutomationTrigger,
    task: Task,
    oldTask: Task | null,
    organizationId: string,
    actorUserId?: string,
  ): Promise<Task> {
    try {
      const automations = await this.automationRepo.find({
        where: {
          projectId: task.projectId,
          organizationId,
          triggerType,
          isActive: true,
        },
      });

      if (automations.length === 0) return task;

      Logger.info(
        `[AutomationEngine] Running ${automations.length} automations for trigger "${triggerType}" on task ${task.id}`,
      );

      // Build context changes
      const changes: Record<string, { from: any; to: any }> = {};
      if (oldTask) {
        changes.status = { from: oldTask.status, to: task.status };
        changes.priority = { from: oldTask.priority, to: task.priority };
        changes.assigneeId = { from: oldTask.assigneeId, to: task.assigneeId };
      } else {
        changes.status = { from: null, to: task.status };
        changes.priority = { from: null, to: task.priority };
        changes.assigneeId = { from: null, to: task.assigneeId };
      }

      const context: AutomationContext = {
        projectId: task.projectId,
        organizationId,
        taskId: task.id,
        userId: actorUserId,
        changes,
        task,
      };

      let updated = false;

      for (const auto of automations) {
        try {
          const conditionsMet = this.evaluateConditions(auto, context);
          if (conditionsMet) {
            const actionType = auto.actionType;
            const config = auto.actionConfig || {};

            switch (actionType) {
              case 'UPDATE_STATUS': {
                const oldVal = task.status;
                const newVal = config.status;
                if (oldVal !== newVal && newVal) {
                  task.status = newVal;
                  updated = true;
                  await this.logHistory(
                    task.id,
                    actorUserId,
                    'status',
                    oldVal,
                    newVal,
                    organizationId,
                  );
                }
                break;
              }
              case 'UPDATE_PRIORITY': {
                const oldVal = task.priority;
                const newVal = config.priority;
                if (oldVal !== newVal && newVal) {
                  task.priority = newVal;
                  updated = true;
                  await this.logHistory(
                    task.id,
                    actorUserId,
                    'priority',
                    oldVal,
                    newVal,
                    organizationId,
                  );
                }
                break;
              }
              case 'UPDATE_ASSIGNEE': {
                const oldVal = task.assigneeId;
                const newVal = config.assigneeId;
                if (oldVal !== newVal && newVal) {
                  task.assigneeId = newVal;
                  task.assigneeIds = [newVal];
                  updated = true;
                  await this.logHistory(
                    task.id,
                    actorUserId,
                    'assigneeId',
                    oldVal,
                    newVal,
                    organizationId,
                  );
                }
                break;
              }
              case 'MOVE_TO_SPRINT': {
                const oldVal = task.sprintId;
                const newVal = config.sprintId;
                if (oldVal !== newVal && newVal) {
                  task.sprintId = newVal;
                  updated = true;
                  await this.logHistory(
                    task.id,
                    actorUserId,
                    'sprintId',
                    oldVal,
                    newVal,
                    organizationId,
                  );
                }
                break;
              }
              case 'ADD_LABEL': {
                if (config.labelId) {
                  await AppDataSource.query(
                    `INSERT INTO task_labels (task_id, label_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                    [task.id, config.labelId],
                  );
                }
                break;
              }
              case 'SET_DUE_DATE': {
                let dueDate: Date | null = null;
                if (
                  config.daysFromNow !== undefined &&
                  config.daysFromNow !== null
                ) {
                  dueDate = new Date();
                  dueDate.setDate(
                    dueDate.getDate() + Number(config.daysFromNow),
                  );
                } else if (config.absoluteDate) {
                  dueDate = new Date(config.absoluteDate);
                }
                if (dueDate) {
                  await this.taskRepo.update({ id: task.id }, {
                    dueDate,
                  } as any);
                  task.dueDate = dueDate;
                  updated = true;
                }
                break;
              }
              case 'SEND_NOTIFICATION': {
                await this.actionSendNotification(context, config.message);
                break;
              }
              default:
                Logger.warn(
                  `[AutomationEngine] Unknown action type: ${actionType}`,
                );
            }

            Logger.info(
              `[AutomationEngine] Executed automation "${auto.name}" (${auto.id})`,
            );

            // Persist a run log entry for this automation
            try {
              await AppDataSource.query(
                `INSERT INTO automation_runs (id, automation_id, task_id, organization_id, triggered_by, actions_run, status, run_at)
                 VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, 'SUCCESS', NOW())`,
                [
                  auto.id,
                  task.id,
                  organizationId,
                  auto.triggerType,
                  JSON.stringify({
                    actionType: auto.actionType,
                    actionConfig: auto.actionConfig,
                  }),
                ],
              );
            } catch (logErr) {
              Logger.warn(
                `[AutomationEngine] Failed to write run log for automation "${auto.id}"`,
                logErr,
              );
            }
          }
        } catch (err) {
          Logger.error(
            `[AutomationEngine] Failed to execute automation "${auto.name}" (${auto.id})`,
            err,
          );
        }
      }

      if (updated) {
        const saved = await this.taskRepo.save(task);
        try {
          getIO().to(`project:${task.projectId}`).emit('task:updated', saved);
        } catch {}
        return saved;
      }

      return task;
    } catch (err) {
      Logger.error(
        `[AutomationEngine] Failed running automations for trigger "${triggerType}"`,
        err,
      );
      return task;
    }
  }

  /**
   * Run all TASK_CREATED automations across the organization (not scoped to a
   * single project) for a newly created task.  Called from TaskService after
   * the task has been persisted.
   */
  async runCreatedAutomations(
    task: any,
    organizationId: string,
  ): Promise<void> {
    try {
      const automations = await this.automationRepo.find({
        where: {
          organizationId,
          triggerType: 'TASK_CREATED' as AutomationTrigger,
          isActive: true,
        },
      });

      if (automations.length === 0) return;

      Logger.info(
        `[AutomationEngine] runCreatedAutomations: ${automations.length} automation(s) for org ${organizationId}`,
      );

      for (const auto of automations) {
        try {
          const config = auto.actionConfig || {};
          const actionType = auto.actionType;

          switch (actionType) {
            case 'UPDATE_STATUS': {
              if (config.status && task.status !== config.status) {
                await this.taskRepo.update(
                  { id: task.id },
                  { status: config.status },
                );
                task.status = config.status;
              }
              break;
            }
            case 'UPDATE_PRIORITY': {
              if (config.priority && task.priority !== config.priority) {
                await this.taskRepo.update(
                  { id: task.id },
                  { priority: config.priority },
                );
                task.priority = config.priority;
              }
              break;
            }
            case 'UPDATE_ASSIGNEE': {
              if (config.assigneeId && task.assigneeId !== config.assigneeId) {
                await this.taskRepo.update({ id: task.id }, {
                  assigneeId: config.assigneeId,
                  assigneeIds: [config.assigneeId],
                } as any);
                task.assigneeId = config.assigneeId;
              }
              break;
            }
            case 'MOVE_TO_SPRINT': {
              if (config.sprintId && task.sprintId !== config.sprintId) {
                await this.taskRepo.update({ id: task.id }, {
                  sprintId: config.sprintId,
                } as any);
                task.sprintId = config.sprintId;
              }
              break;
            }
            case 'ADD_LABEL': {
              if (config.labelId) {
                await AppDataSource.query(
                  `INSERT INTO task_labels (task_id, label_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`,
                  [task.id, config.labelId],
                );
              }
              break;
            }
            case 'SET_DUE_DATE': {
              let dueDate: Date | null = null;
              if (
                config.daysFromNow !== undefined &&
                config.daysFromNow !== null
              ) {
                dueDate = new Date();
                dueDate.setDate(dueDate.getDate() + Number(config.daysFromNow));
              } else if (config.absoluteDate) {
                dueDate = new Date(config.absoluteDate);
              }
              if (dueDate) {
                await this.taskRepo.update({ id: task.id }, { dueDate } as any);
                task.dueDate = dueDate;
              }
              break;
            }
            case 'SEND_NOTIFICATION': {
              const context: AutomationContext = {
                projectId: task.projectId,
                organizationId,
                taskId: task.id,
                task,
              };
              await this.actionSendNotification(context, config.message);
              break;
            }
            default:
              Logger.warn(
                `[AutomationEngine] runCreatedAutomations: unknown action type "${actionType}"`,
              );
          }

          Logger.info(
            `[AutomationEngine] runCreatedAutomations: executed automation "${auto.name}" (${auto.id})`,
          );

          // Persist run log
          try {
            await AppDataSource.query(
              `INSERT INTO automation_runs (id, automation_id, task_id, organization_id, triggered_by, actions_run, status, run_at)
               VALUES (gen_random_uuid(), $1, $2, $3, $4, $5, 'SUCCESS', NOW())`,
              [
                auto.id,
                task.id,
                organizationId,
                auto.triggerType,
                JSON.stringify({
                  actionType: auto.actionType,
                  actionConfig: auto.actionConfig,
                }),
              ],
            );
          } catch (logErr) {
            Logger.warn(
              `[AutomationEngine] runCreatedAutomations: failed to write run log for automation "${auto.id}"`,
              logErr,
            );
          }
        } catch (err) {
          Logger.error(
            `[AutomationEngine] runCreatedAutomations: failed to execute automation "${auto.name}" (${auto.id})`,
            err,
          );
        }
      }
    } catch (err) {
      Logger.error(`[AutomationEngine] runCreatedAutomations: failed`, err);
    }
  }

  private evaluateConditions(
    automation: Automation,
    context: AutomationContext,
  ): boolean {
    const config = automation.triggerConfig;
    if (!config) return true;

    if (config.fromStatus && context.changes?.status) {
      if (context.changes.status.from !== config.fromStatus) return false;
    }
    if (config.toStatus && context.changes?.status) {
      if (context.changes.status.to !== config.toStatus) return false;
    }
    if (config.priority && context.changes?.priority) {
      if (context.changes.priority.to !== config.priority) return false;
    }
    if (config.assigneeId && context.changes?.assigneeId) {
      if (context.changes.assigneeId.to !== config.assigneeId) return false;
    }
    if (config.taskType && context.task) {
      if ((context.task as any).taskType !== config.taskType) return false;
    }

    return true;
  }

  private async logHistory(
    taskId: string,
    userId: string | undefined,
    field: string,
    oldValue: string | undefined,
    newValue: string | undefined,
    organizationId: string,
  ): Promise<void> {
    try {
      await this.historyRepo.save(
        this.historyRepo.create({
          taskId,
          userId,
          field,
          oldValue,
          newValue,
          organizationId,
        }),
      );
    } catch (err) {
      Logger.error(
        `[AutomationEngine] Failed to log task history for ${field}`,
        err,
      );
    }
  }

  private async actionSendNotification(
    context: AutomationContext,
    message?: string,
  ): Promise<void> {
    try {
      const { Notification } =
        await import('../../activity/entities/notification.entity.js');
      const notifRepo = AppDataSource.getRepository(Notification);
      if (context.userId) {
        await notifRepo.save(
          notifRepo.create({
            userId: context.userId,
            organizationId: context.organizationId,
            type: 'AUTOMATION',
            title: 'Automation triggered',
            message: message || 'An automation was executed on your task.',
            resourceType: 'TASK',
            resourceId: context.taskId,
          } as any),
        );
      }
    } catch (err) {
      Logger.error(`[AutomationEngine] Failed to send notification`, err);
    }
  }
}
