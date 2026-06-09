import { AppDataSource } from '../../../config/data-source.js';
import { Task, TaskStatus } from '../entities/task.entity.js';
import {
  TaskRecurrence,
  RecurrenceInterval,
} from '../entities/task-recurrence.entity.js';

export interface TaskFilters {
  page?: string;
  limit?: string;
  status?: string;
  priority?: string;
  assigneeId?: string;
  sprintId?: string;
  search?: string;
  sortBy?: string;
  sortOrder?: string;
  labelId?: string;
  isArchived?: boolean | string;
  groupBy?: string;
  parentTaskId?: string;
  includeSubtasks?: boolean | string;
  taskType?: string | string[];
  dueDateFrom?: string;
  dueDateTo?: string;
  watcherId?: string;
}

export interface CreateTaskInput {
  name: string;
  description?: string;
  priority?: string;
  status?: string;
  assigneeId?: string | null;
  assigneeIds?: string[];
  dueDate?: string;
  startDate?: string;
  estimatedHours?: number;
  isChangeRequest?: boolean;
  price?: number;
  parentTaskId?: string | null;
  taskType?: string;
  storyPoints?: number;
  sprintId?: string | null;
  labels?: string[];
  projectId: string;
  organizationId: string;
  createdBy?: string;
  teamId?: string;
  sortOrder?: number;
  taskNumber?: number;
  taskKey?: string;
  approvedBy?: string | null;
}

export type UpdateTaskInput = Partial<
  Omit<CreateTaskInput, 'projectId' | 'organizationId' | 'createdBy' | 'teamId'>
>;
import { AppError } from '../../../common/exceptions/app-error.js';
import { In, IsNull } from 'typeorm';
import { BaseService } from '../../../common/base/base.service.js';
import { ActivityService } from '../../activity/services/activity.service.js';
import { NotificationService } from '../../activity/services/notification.service.js';
import { NotificationType } from '../../activity/entities/notification.entity.js';
import { EmailService } from '../../../common/services/email.service.js';
import { User } from '../../user/entities/user.entity.js';
import { Project } from '../entities/project.entity.js';
import { cryptoUtils } from '../../../common/utils/crypto.utils.js';
import { env } from '../../../config/env.js';
import { sanitize } from '../../../common/utils/sanitize.utils.js';
import { TaskHistoryService } from './task-history.service.js';
import { AutomationEngineService } from './automation-engine.service.js';
import { Logger } from '../../../common/logger/logger.js';
import { getIO } from '../../../config/socket.js';

export class TaskService extends BaseService {
  private repo = AppDataSource.getRepository(Task);
  private activityService = new ActivityService();
  private notificationService = new NotificationService();
  private emailService = new EmailService();
  private userRepo = AppDataSource.getRepository(User);
  private projectRepo = AppDataSource.getRepository(Project);
  private projectMemberRepo = AppDataSource.getRepository('ProjectMember');

  async listByProject(
    projectId: string,
    organizationId: string,
    filters: TaskFilters = {},
  ) {
    const page = parseInt(filters.page ?? '0', 10) || 0;
    const limit = Math.min(parseInt(filters.limit ?? '50', 10) || 50, 200);

    const qb = this.repo
      .createQueryBuilder('task')
      .leftJoinAndSelect('task.assignee', 'assignee')
      .where('task.projectId = :projectId', { projectId })
      .andWhere('task.organizationId = :organizationId', { organizationId });

    if (filters.parentTaskId) {
      qb.andWhere('task.parentTaskId = :parentTaskId', {
        parentTaskId: filters.parentTaskId,
      });
    } else if (
      filters.includeSubtasks !== 'true' &&
      filters.includeSubtasks !== true
    ) {
      qb.andWhere('task.parentTaskId IS NULL');
    }

    if (filters.status) {
      const statuses = Array.isArray(filters.status)
        ? filters.status
        : [filters.status];
      qb.andWhere('task.status IN (:...statuses)', { statuses });
    }

    if (filters.priority) {
      const priorities = Array.isArray(filters.priority)
        ? filters.priority
        : [filters.priority];
      qb.andWhere('task.priority IN (:...priorities)', { priorities });
    }

    if (filters.taskType) {
      const taskTypes = Array.isArray(filters.taskType)
        ? filters.taskType
        : [filters.taskType];
      qb.andWhere('task.taskType IN (:...taskTypes)', { taskTypes });
    }

    if (filters.assigneeId) {
      if (filters.assigneeId === 'null' || filters.assigneeId === 'none') {
        qb.andWhere('task.assigneeId IS NULL');
      } else if (filters.assigneeId.includes(',')) {
        const assigneeIds = filters.assigneeId
          .split(',')
          .map((id) => id.trim())
          .filter(Boolean);
        const params: Record<string, string> = {};
        const conditions = assigneeIds.map((id, i) => {
          params[`aid${i}`] = id;
          params[`aidLike${i}`] = `%${id}%`;
          return `(task.assigneeId = :aid${i} OR task.assigneeIds LIKE :aidLike${i})`;
        });
        qb.andWhere(`(${conditions.join(' OR ')})`, params);
      } else {
        qb.andWhere(
          '(task.assigneeId = :assigneeId OR task.assigneeIds LIKE :assigneeIdLike)',
          {
            assigneeId: filters.assigneeId,
            assigneeIdLike: `%${filters.assigneeId}%`,
          },
        );
      }
    }

    if (filters.sprintId) {
      qb.andWhere('task.sprintId = :sprintId', { sprintId: filters.sprintId });
    }

    if (filters.isArchived !== undefined) {
      const isArchived =
        filters.isArchived === 'true' || filters.isArchived === true;
      qb.andWhere('task.isArchived = :isArchived', { isArchived });
    } else {
      qb.andWhere('task.isArchived = false');
    }

    if (filters.search) {
      qb.andWhere('(task.name ILIKE :search OR task.taskKey ILIKE :search)', {
        search: `%${filters.search}%`,
      });
    }

    if (filters.dueDateFrom) {
      qb.andWhere('task.dueDate >= :dueDateFrom', {
        dueDateFrom: new Date(filters.dueDateFrom),
      });
    }

    if (filters.dueDateTo) {
      qb.andWhere('task.dueDate <= :dueDateTo', {
        dueDateTo: new Date(filters.dueDateTo),
      });
    }

    if (filters.labelId) {
      qb.innerJoin(
        'task.labels',
        'filterLabel',
        'filterLabel.id IN (:...labelIds)',
        { labelIds: filters.labelId.split(',') },
      );
    }

    if (filters.watcherId) {
      qb.andWhere('task.watcherIds LIKE :watcherIdFilter', {
        watcherIdFilter: '%' + filters.watcherId + '%',
      });
    }

    const allowedSortFields = [
      'createdAt',
      'dueDate',
      'priority',
      'name',
      'sortOrder',
      'taskKey',
    ];
    const sortBy =
      filters.sortBy && allowedSortFields.includes(filters.sortBy)
        ? filters.sortBy
        : 'sortOrder';
    const sortOrder = filters.sortOrder === 'DESC' ? 'DESC' : 'ASC';

    qb.orderBy(`task.${sortBy}`, sortOrder);

    qb.skip(page * limit).take(limit);

    const [tasks, total] = await qb.getManyAndCount();

    // Attach subtask counts via a single batched query
    if (tasks.length > 0) {
      const taskIds = tasks.map((t) => t.id);
      const subtaskCounts = await this.repo
        .createQueryBuilder('sub')
        .select('sub.parentTaskId', 'parentTaskId')
        .addSelect('COUNT(sub.id)', 'cnt')
        .where('sub.parentTaskId IN (:...taskIds)', { taskIds })
        .groupBy('sub.parentTaskId')
        .getRawMany<{ parentTaskId: string; cnt: string }>();
      const countMap: Record<string, number> = {};
      for (const row of subtaskCounts) {
        countMap[row.parentTaskId] = parseInt(row.cnt, 10);
      }
      for (const task of tasks) {
        (task as Task & { subtasksCount: number }).subtasksCount =
          countMap[task.id] ?? 0;
      }
    }

    const allAssigneeIds = Array.from(
      new Set(tasks.flatMap((t) => t.assigneeIds || []).filter((id) => !!id)),
    );

    let usersMap: Record<string, User> = {};
    if (allAssigneeIds.length > 0) {
      const users = await this.userRepo.find({
        where: { id: In(allAssigneeIds) },
        select: { id: true, name: true, email: true, avatarUrl: true },
      });
      usersMap = users.reduce(
        (acc, user) => {
          acc[user.id] = user;
          return acc;
        },
        {} as Record<string, User>,
      );
    }

    const decryptedTasks = tasks.map((task) => {
      const taskAssigneeIds = task.assigneeIds || [];
      const assignees = taskAssigneeIds
        .map((id) => usersMap[id])
        .filter((u) => !!u);

      return {
        ...task,
        description: task.description
          ? cryptoUtils.decrypt(task.description, env.encryptionSecret)
          : task.description,
        assignees,
      };
    });

    return { tasks: decryptedTasks, total, page, limit };
  }

  async getTaskById(id: string, organizationId: string) {
    const task = await this.repo.findOne({
      where: { id, organizationId },
      relations: {
        assignee: true,
        subtasks: {
          assignee: true,
        },
        parentTask: true,
        project: true,
      } as any,
    });
    if (!task) throw new Error('Task not found');
    if (task.description) {
      task.description = cryptoUtils.decrypt(
        task.description,
        env.encryptionSecret,
      );
    }
    if (task.subtasks) {
      task.subtasks = task.subtasks.map((subtask) => {
        if (subtask.description) {
          subtask.description = cryptoUtils.decrypt(
            subtask.description,
            env.encryptionSecret,
          );
        }
        return subtask;
      });
    }

    const taskAssigneeIds = task.assigneeIds || [];
    const subtaskAssigneeIds =
      task.subtasks?.flatMap((s) => s.assigneeIds || []) || [];
    const allIds = Array.from(
      new Set([...taskAssigneeIds, ...subtaskAssigneeIds]),
    ).filter(Boolean);

    if (allIds.length > 0) {
      const users = await this.userRepo.find({
        where: { id: In(allIds) },
        select: { id: true, name: true, email: true, avatarUrl: true },
      });
      const usersMap = users.reduce(
        (acc, u) => {
          acc[u.id] = u;
          return acc;
        },
        {} as Record<string, User>,
      );

      task.assignees = taskAssigneeIds
        .map((id) => usersMap[id])
        .filter(Boolean);
      if (task.subtasks) {
        task.subtasks.forEach((subtask) => {
          subtask.assignees = (subtask.assigneeIds || [])
            .map((id) => usersMap[id])
            .filter(Boolean);
        });
      }
    } else {
      task.assignees = [];
      if (task.subtasks) {
        task.subtasks.forEach((subtask) => {
          subtask.assignees = [];
        });
      }
    }

    return task;
  }

  async listPublicByProject(projectId: string, slug: string) {
    const projectRepo = AppDataSource.getRepository(Project);
    const project = await projectRepo.findOne({
      where: { id: projectId, organization: { slug } },
      relations: {
        organization: true,
      } as any,
    });
    if (!project) return [];
    const tasks = await this.repo.find({
      where: { projectId, organizationId: project.organizationId },
      select: {
        id: true,
        name: true,
        description: true,
        status: true,
        dueDate: true,
        createdAt: true,
      },
      order: { createdAt: 'DESC' },
    });
    return tasks.map((task) => ({
      ...task,
      description: task.description
        ? cryptoUtils.decrypt(task.description, env.encryptionSecret)
        : task.description,
    }));
  }

  async createTask(data: CreateTaskInput & Record<string, unknown>) {
    return this.safeExecute(async () => {
      if (data.teamId) {
        const { Team } =
          await import('../../organization/entities/team.entity.js');
        const team = await AppDataSource.getRepository(Team).findOne({
          where: { id: data.teamId, organizationId: data.organizationId },
          relations: { members: { user: true } } as any,
        });
        if (team?.members?.length) {
          const teamUserIds = (
            team.members as Array<{ userId?: string; user?: { id: string } }>
          )
            .map((m) => m.userId ?? m.user?.id)
            .filter((id): id is string => !!id);
          data.assigneeIds = Array.from(
            new Set([...(data.assigneeIds ?? []), ...teamUserIds]),
          );
        }
        delete data.teamId;
      }

      const uuidFields = [
        'assigneeId',
        'sprintId',
        'parentTaskId',
        'approvedBy',
      ];
      for (const field of uuidFields) {
        if (data[field] !== undefined && !data[field]) {
          data[field] = null;
        }
      }
      if (data.assigneeIds) {
        data.assigneeIds = data.assigneeIds.filter((id: string) => !!id);
      }

      const project = await this.projectRepo.findOne({
        where: { id: data.projectId, organizationId: data.organizationId },
      });
      if (!project) throw new Error('Project not found');

      if (data.assigneeIds && data.assigneeIds.length > 0) {
        const assigneeIds = Array.isArray(data.assigneeIds)
          ? data.assigneeIds
          : [data.assigneeIds];
        data.assigneeIds = assigneeIds;
        data.assigneeId = assigneeIds[0] || null;

        const orgMemberRepo = AppDataSource.getRepository('OrganizationMember');
        for (const uid of assigneeIds) {
          const isOrgMember = await orgMemberRepo.findOne({
            where: {
              organizationId: data.organizationId,
              userId: uid,
            },
          });

          if (!isOrgMember) {
            throw new Error(
              `Assignee ${uid} is not a member of this organization`,
            );
          }

          if (project.isPrivate) {
            const isProjectMember = await this.projectMemberRepo.findOne({
              where: {
                projectId: data.projectId,
                userId: uid,
                organizationId: data.organizationId,
              },
            });
            if (!isProjectMember) {
              throw new Error(
                `Assignee ${uid} is not a member of this private project`,
              );
            }
          }
        }
      } else if (data.assigneeId) {
        data.assigneeIds = [data.assigneeId];
        const orgMemberRepo = AppDataSource.getRepository('OrganizationMember');
        const isOrgMember = await orgMemberRepo.findOne({
          where: {
            organizationId: data.organizationId,
            userId: data.assigneeId,
          },
        });

        if (!isOrgMember) {
          throw new Error('Assignee is not a member of this organization');
        }

        if (project.isPrivate) {
          const isProjectMember = await this.projectMemberRepo.findOne({
            where: {
              projectId: data.projectId,
              userId: data.assigneeId,
              organizationId: data.organizationId,
            },
          });
          if (!isProjectMember) {
            throw new Error('Assignee is not a member of this private project');
          }
        }
      }

      if (data.description) {
        data.description = cryptoUtils.encrypt(
          sanitize(data.description),
          env.encryptionSecret,
        );
      }

      const projectKey =
        project.projectKey ||
        project.name
          .substring(0, 3)
          .toUpperCase()
          .replace(/[^A-Z]/g, '') ||
        'TSK';
      const maxTaskQuery = await this.repo
        .createQueryBuilder('task')
        .select('MAX(task.task_number)', 'maxNum')
        .addSelect('MAX(task.sort_order)', 'maxSort')
        .where('task.project_id = :projectId', { projectId: data.projectId })
        .getRawOne();

      const taskNumber = (parseInt(maxTaskQuery?.maxNum, 10) || 0) + 1;
      const sortOrder = (parseInt(maxTaskQuery?.maxSort, 10) || 0) + 1000;

      data.taskNumber = taskNumber;
      data.taskKey = `${projectKey}-${taskNumber}`;
      if (data.sortOrder === undefined) {
        data.sortOrder = sortOrder;
      }

      if (data.parentTaskId && !data.sprintId) {
        const parent = await this.repo.findOne({
          where: { id: data.parentTaskId as string },
          select: { sprintId: true } as any,
        });
        if (parent?.sprintId) {
          data.sprintId = parent.sprintId;
        }
      }

      const task = this.repo.create(data as any) as unknown as Task;
      const saved = await this.repo.save(task);

      try {
        const { AutomationEngineService } =
          await import('./automation-engine.service.js');
        const engine = new AutomationEngineService();
        await engine.runCreatedAutomations(saved, data.organizationId);
      } catch (automationErr) {
        Logger.warn(
          `Automation engine error on task create: ${String(automationErr)}`,
        );
      }

      const automationEngine = new AutomationEngineService();
      const finalSaved = await automationEngine.runAutomations(
        'TASK_CREATED',
        saved as unknown as Task,
        null,
        data.organizationId,
        data.createdBy,
      );

      await this.activityService.log({
        organizationId: data.organizationId,
        userId: data.createdBy,
        action: 'TASK_CREATED',
        resourceType: 'PROJECT',
        resourceId: data.projectId,
        metadata: { taskName: finalSaved.name },
      });

      const notifyUserIds =
        finalSaved.assigneeIds && finalSaved.assigneeIds.length > 0
          ? finalSaved.assigneeIds
          : finalSaved.assigneeId
            ? [finalSaved.assigneeId]
            : [];

      for (const uid of notifyUserIds) {
        await this.notificationService.create({
          userId: uid,
          organizationId: data.organizationId,
          type: NotificationType.TASK_ASSIGNED,
          message: `You have been assigned a new task: ${finalSaved.name}`,
          data: {
            projectId: data.projectId,
            taskId: finalSaved.id,
          },
        });

        const assignee = await this.userRepo.findOneBy({
          id: uid,
        });
        const project = await this.projectRepo.findOneBy({
          id: data.projectId,
        });

        if (assignee && project) {
          await this.emailService.sendTaskAssignedEmail(
            assignee.email,
            assignee.name,
            finalSaved.name,
            project.name,
          );
        }
      }

      getIO()
        .to(`project:${finalSaved.projectId}`)
        .emit('task:created', finalSaved);

      return finalSaved;
    }, 'TaskService.createTask');
  }

  async updateTask(
    id: string,
    organizationId: string,
    data: UpdateTaskInput & Record<string, unknown>,
    userId?: string,
  ) {
    return this.safeExecute(async () => {
      const uuidFields = [
        'assigneeId',
        'sprintId',
        'parentTaskId',
        'approvedBy',
      ];
      for (const field of uuidFields) {
        if (data[field] !== undefined && !data[field]) {
          data[field] = null;
        }
      }
      if (data.assigneeIds) {
        data.assigneeIds = data.assigneeIds.filter((id: string) => !!id);
      }

      if (data.watcherIds) {
        data.watcherIds = (data.watcherIds as string[]).filter((id) => !!id);
      }

      const task = await this.repo.findOne({ where: { id, organizationId } });
      if (!task) throw new Error('Task not found');

      if (data.assigneeIds) {
        const assigneeIds = Array.isArray(data.assigneeIds)
          ? data.assigneeIds
          : [data.assigneeIds];
        data.assigneeIds = assigneeIds;
        data.assigneeId = assigneeIds[0] || null;

        const orgMemberRepo = AppDataSource.getRepository('OrganizationMember');
        const project = await this.projectRepo.findOneBy({
          id: task.projectId,
        });

        for (const uid of assigneeIds) {
          const isOrgMember = await orgMemberRepo.findOne({
            where: {
              organizationId,
              userId: uid,
            },
          });
          if (!isOrgMember) {
            throw new Error(
              `Assignee ${uid} is not a member of this organization`,
            );
          }

          if (project?.isPrivate) {
            const isProjectMember = await this.projectMemberRepo.findOne({
              where: {
                projectId: task.projectId,
                userId: uid,
                organizationId,
              },
            });
            if (!isProjectMember) {
              throw new Error(
                `Assignee ${uid} is not a member of this private project`,
              );
            }
          }
        }
      } else if (data.assigneeId && data.assigneeId !== task.assigneeId) {
        data.assigneeIds = [data.assigneeId];
        const project = await this.projectRepo.findOneBy({
          id: task.projectId,
        });
        if (project?.isPrivate) {
          const isProjectMember = await this.projectMemberRepo.findOne({
            where: {
              projectId: task.projectId,
              userId: data.assigneeId,
              organizationId,
            },
          });
          if (!isProjectMember) {
            throw new Error('Assignee is not a member of this private project');
          }
        }
      }

      const historyService = new TaskHistoryService();
      const fieldsToTrack = [
        'name',
        'status',
        'priority',
        'taskType',
        'assigneeId',
        'assigneeIds',
        'estimatedHours',
        'storyPoints',
        'dueDate',
        'startDate',
        'isArchived',
      ];

      for (const field of fieldsToTrack) {
        if (data[field] !== undefined) {
          const oldVal = (task as any)[field];
          const newVal = data[field];

          let oldCompare = oldVal;
          let newCompare = newVal;

          if (oldVal instanceof Date) {
            oldCompare = oldVal.toISOString();
          }
          if (newVal instanceof Date) {
            newCompare = newVal.toISOString();
          } else if (newVal && (field === 'dueDate' || field === 'startDate')) {
            newCompare = new Date(newVal as string | number).toISOString();
          }

          if (oldCompare !== newCompare) {
            await historyService.create({
              taskId: task.id,
              userId,
              field,
              oldValue:
                oldVal !== null && oldVal !== undefined
                  ? String(oldVal)
                  : undefined,
              newValue:
                newVal !== null && newVal !== undefined
                  ? String(newVal)
                  : undefined,
              organizationId,
            });
          }
        }
      }

      if (data.description !== undefined) {
        const oldDesc = task.description
          ? cryptoUtils.decrypt(task.description, env.encryptionSecret)
          : '';
        const newDesc = data.description || '';
        if (oldDesc !== newDesc) {
          await historyService.create({
            taskId: task.id,
            userId,
            field: 'description',
            oldValue: oldDesc
              ? oldDesc.length > 60
                ? oldDesc.substring(0, 60) + '...'
                : oldDesc
              : undefined,
            newValue: newDesc
              ? newDesc.length > 60
                ? newDesc.substring(0, 60) + '...'
                : newDesc
              : undefined,
            organizationId,
          });
        }
      }

      if (data.description) {
        data.description = cryptoUtils.encrypt(
          sanitize(data.description),
          env.encryptionSecret,
        );
      }

      await this.repo.update({ id, organizationId }, data as any);
      const updated = await this.repo.findOne({
        where: { id, organizationId },
        relations: {
          assignee: true,
        } as any,
      });
      if (updated?.description) {
        updated.description = cryptoUtils.decrypt(
          updated.description,
          env.encryptionSecret,
        );
      }

      let finalTask: Task | null = updated;
      if (updated) {
        const automationEngine = new AutomationEngineService();
        if (data.status !== undefined && data.status !== task.status) {
          finalTask = await automationEngine.runAutomations(
            'STATUS_CHANGED',
            finalTask as Task,
            task,
            organizationId,
            userId,
          );
          if (data.status === 'DONE') {
            finalTask = await automationEngine.runAutomations(
              'TASK_COMPLETED',
              finalTask as Task,
              task,
              organizationId,
              userId,
            );
          }
        }
        if (
          data.assigneeId !== undefined &&
          data.assigneeId !== task.assigneeId
        ) {
          finalTask = await automationEngine.runAutomations(
            'ASSIGNEE_CHANGED',
            finalTask as Task,
            task,
            organizationId,
            userId,
          );
        }
        if (data.priority !== undefined && data.priority !== task.priority) {
          finalTask = await automationEngine.runAutomations(
            'PRIORITY_CHANGED',
            finalTask as Task,
            task,
            organizationId,
            userId,
          );
        }
      }

      if (finalTask) {
        getIO()
          .to(`project:${finalTask.projectId}`)
          .emit('task:updated', finalTask);
      }

      return finalTask;
    }, 'TaskService.updateTask');
  }

  async approveTask(id: string, organizationId: string, userId: string) {
    return this.safeExecute(async () => {
      await this.repo.update(
        { id, organizationId },
        {
          status: TaskStatus.DONE,
          approvedBy: userId,
          approvedAt: new Date(),
        },
      );

      await this.activityService.log({
        organizationId,
        userId,
        action: 'TASK_APPROVED',
        resourceType: 'PROJECT',
        resourceId: id,
      });

      const task = await this.repo.findOne({ where: { id, organizationId } });
      if (task?.createdBy) {
        await this.notificationService.create({
          userId: task.createdBy,
          organizationId,
          type: NotificationType.TASK_APPROVED,
          message: `Your task "${task.name}" has been approved`,
          data: { projectId: task.projectId, taskId: id },
        });
      }

      if (task) {
        getIO().to(`project:${task.projectId}`).emit('task:updated', task);
      }

      return task;
    }, 'TaskService.approveTask');
  }

  async approvePublicTask(
    id: string,
    projectId: string,
    slug: string,
    clientName: string,
  ) {
    return this.safeExecute(async () => {
      const project = await this.projectRepo.findOne({
        where: { id: projectId, organization: { slug } },
      });

      if (!project) {
        throw new Error('Project not found or unauthorized');
      }

      const task = await this.repo.findOneByOrFail({
        id,
        projectId,
        organizationId: project.organizationId,
      });

      task.status = TaskStatus.DONE;
      task.approvedAt = new Date();
      task.clientApprovedName = clientName;

      await this.repo.save(task);

      await this.activityService.log({
        organizationId: project.organizationId,
        action: 'TASK_APPROVED',
        resourceType: 'PROJECT',
        resourceId: projectId,
        metadata: {
          taskName: task.name,
          approvedBy: clientName,
          isPublic: true,
        },
      });

      if (task.createdBy) {
        await this.notificationService.create({
          userId: task.createdBy,
          organizationId: project.organizationId,
          type: NotificationType.TASK_APPROVED,
          message: `Deliverable "${task.name}" has been approved by client ${clientName}`,
          data: { projectId, taskId: id },
        });
      }

      if (task) {
        getIO().to(`project:${projectId}`).emit('task:updated', task);
      }

      return task;
    }, 'TaskService.approvePublicTask');
  }

  async rejectTask(id: string, organizationId: string, userId: string) {
    return this.safeExecute(async () => {
      await this.repo.update(
        { id, organizationId },
        {
          status: TaskStatus.IN_PROGRESS,
        },
      );

      await this.activityService.log({
        organizationId,
        userId,
        action: 'TASK_REJECTED',
        resourceType: 'PROJECT',
        resourceId: id,
      });

      const task = await this.repo.findOne({ where: { id, organizationId } });
      if (task) {
        getIO().to(`project:${task.projectId}`).emit('task:updated', task);
      }
      return task;
    }, 'TaskService.rejectTask');
  }

  async deleteTask(id: string, organizationId: string, userId: string) {
    return this.safeExecute(async () => {
      const task = await this.repo.findOne({ where: { id, organizationId } });
      if (!task) return null;

      await this.repo.delete({ id, organizationId });

      getIO()
        .to(`project:${task.projectId}`)
        .emit('task:deleted', { id, projectId: task.projectId });

      await this.activityService.log({
        organizationId,
        userId,
        action: 'TASK_DELETED',
        resourceType: 'PROJECT',
        resourceId: task.projectId,
        metadata: { taskName: task.name },
      });

      return true;
    }, 'TaskService.deleteTask');
  }

  async duplicateTask(id: string, organizationId: string, userId: string) {
    return this.safeExecute(async () => {
      const original = await this.repo.findOne({
        where: { id, organizationId },
      });
      if (!original) throw new Error('Task not found');

      const project = await this.projectRepo.findOne({
        where: { id: original.projectId, organizationId },
      });
      if (!project) throw new Error('Project not found');

      const maxTaskQuery = await this.repo
        .createQueryBuilder('task')
        .select('MAX(task.task_number)', 'maxNum')
        .addSelect('MAX(task.sort_order)', 'maxSort')
        .where('task.project_id = :projectId', {
          projectId: original.projectId,
        })
        .getRawOne();

      const taskNumber = (parseInt(maxTaskQuery?.maxNum, 10) || 0) + 1;
      const sortOrder = (parseInt(maxTaskQuery?.maxSort, 10) || 0) + 1000;
      const projectKey =
        project.projectKey ||
        project.name
          .substring(0, 3)
          .toUpperCase()
          .replace(/[^A-Z]/g, '') ||
        'TSK';

      const duplicate = this.repo.create({
        name: `${original.name} (copy)`,
        description: original.description,
        status: 'TODO',
        priority: original.priority,
        taskType: original.taskType,
        estimatedHours: original.estimatedHours,
        storyPoints: original.storyPoints,
        sprintId: original.sprintId,
        parentTaskId: original.parentTaskId,
        assigneeId: original.assigneeId,
        assigneeIds: original.assigneeIds,
        projectId: original.projectId,
        organizationId,
        createdBy: userId,
        taskNumber,
        taskKey: `${projectKey}-${taskNumber}`,
        sortOrder,
        isChangeRequest: original.isChangeRequest,
        price: original.price,
        startDate: original.startDate,
        dueDate: original.dueDate,
      } as any);

      const saved = (await this.repo.save(duplicate)) as unknown as Task;

      getIO().to(`project:${original.projectId}`).emit('task:created', saved);

      await this.activityService.log({
        organizationId,
        userId,
        action: 'TASK_CREATED',
        resourceType: 'PROJECT',
        resourceId: original.projectId,
        metadata: { taskName: saved.name, duplicatedFrom: original.name },
      });

      return saved;
    }, 'TaskService.duplicateTask');
  }

  async bulkUpdate(
    organizationId: string,
    data: { taskIds: string[]; updates: Record<string, any> },
  ) {
    return this.safeExecute(async () => {
      if (!data.taskIds?.length) throw new Error('No task IDs provided');
      await this.repo
        .createQueryBuilder()
        .update(Task)
        .set(data.updates)
        .where('id IN (:...ids)', { ids: data.taskIds })
        .andWhere('organization_id = :organizationId', { organizationId })
        .execute();
      return { updated: data.taskIds.length };
    }, 'TaskService.bulkUpdate');
  }

  async getTasksCsvData(projectId: string, organizationId: string) {
    return this.safeExecute(async () => {
      const tasks = await this.repo.find({
        where: { projectId, organizationId },
        relations: {
          assignee: true,
        } as any,
        order: { taskNumber: 'ASC' },
      });

      const customFieldRepo = AppDataSource.getRepository('CustomField');
      const customFieldValueRepo =
        AppDataSource.getRepository('CustomFieldValue');

      const customFields = (await customFieldRepo.find({
        where: [
          { projectId, organizationId },
          { projectId: IsNull(), organizationId },
        ],
        order: { name: 'ASC' },
      })) as any[];

      const taskIds = tasks.map((t) => t.id);
      let values: Array<{
        taskId: string;
        customFieldId: string;
        value: string;
      }> = [];
      if (taskIds.length > 0) {
        values = (await customFieldValueRepo.find({
          where: {
            taskId: In(taskIds),
            organizationId,
          },
        })) as any[];
      }

      const valuesByTask: Record<string, Record<string, string>> = {};
      for (const val of values) {
        if (!valuesByTask[val.taskId]) {
          valuesByTask[val.taskId] = {};
        }
        valuesByTask[val.taskId][val.customFieldId] = val.value || '';
      }

      const headers = [
        'ID',
        'Key',
        'Name',
        'Description',
        'Status',
        'Priority',
        'Type',
        'Story Points',
        'Assignee',
        'Estimated Hours',
        'Logged Hours',
        'Start Date',
        'Due Date',
        'Created At',
        ...customFields.map((cf) => `CF: ${cf.name}`),
      ];

      const rows = tasks.map((task) => {
        const desc = task.description
          ? cryptoUtils.decrypt(task.description, env.encryptionSecret)
          : '';
        const taskValues = valuesByTask[task.id] || {};
        const cfValues = customFields.map((cf) => taskValues[cf.id] || '');

        return [
          task.id,
          task.taskKey || '',
          task.name,
          desc,
          task.status,
          task.priority,
          task.taskType,
          task.storyPoints !== null && task.storyPoints !== undefined
            ? String(task.storyPoints)
            : '',
          task.assignee ? task.assignee.name : '',
          String(task.estimatedHours),
          String(task.loggedHours),
          task.startDate ? task.startDate.toISOString() : '',
          task.dueDate ? task.dueDate.toISOString() : '',
          task.createdAt ? task.createdAt.toISOString() : '',
          ...cfValues,
        ];
      });

      return { headers, rows };
    }, 'TaskService.getTasksCsvData');
  }

  async watchTask(
    taskId: string,
    userId: string,
    organizationId: string,
  ): Promise<void> {
    const task = await this.repo.findOne({
      where: { id: taskId, organizationId } as any,
    });
    if (!task) throw new AppError('Task not found', 404);
    const watchers: string[] = task.watcherIds || [];
    if (!watchers.includes(userId)) {
      watchers.push(userId);
      await this.repo.update({ id: taskId } as any, { watcherIds: watchers });
    }
  }

  async unwatchTask(
    taskId: string,
    userId: string,
    organizationId: string,
  ): Promise<void> {
    const task = await this.repo.findOne({
      where: { id: taskId, organizationId } as any,
    });
    if (!task) throw new AppError('Task not found', 404);
    const watchers: string[] = (task.watcherIds || []).filter(
      (id: string) => id !== userId,
    );
    await this.repo.update({ id: taskId } as any, { watcherIds: watchers });
  }

  // ── Recurrence ────────────────────────────────────────────────────────────

  private recurrenceRepo = AppDataSource.getRepository(TaskRecurrence);

  async getRecurrence(taskId: string, organizationId: string) {
    return this.recurrenceRepo.findOne({
      where: { taskId, organizationId, isActive: true } as any,
    });
  }

  async setRecurrence(
    taskId: string,
    organizationId: string,
    data: {
      interval: RecurrenceInterval;
      dayOfWeek?: number;
      dayOfMonth?: number;
    },
  ) {
    return this.safeExecute(async () => {
      const task = await this.repo.findOne({
        where: { id: taskId, organizationId } as any,
      });
      if (!task) throw new AppError('Task not found', 404);

      // Deactivate any existing recurrence
      await this.recurrenceRepo.update({ taskId, organizationId } as any, {
        isActive: false,
      });

      const nextRunAt = this.computeNextRun(
        data.interval,
        data.dayOfWeek,
        data.dayOfMonth,
      );

      const rec = this.recurrenceRepo.create({
        taskId,
        organizationId,
        interval: data.interval,
        dayOfWeek: data.dayOfWeek,
        dayOfMonth: data.dayOfMonth,
        nextRunAt,
        isActive: true,
      });
      return this.recurrenceRepo.save(rec);
    }, 'TaskService.setRecurrence');
  }

  async deleteRecurrence(taskId: string, organizationId: string) {
    await this.recurrenceRepo.update({ taskId, organizationId } as any, {
      isActive: false,
    });
  }

  private computeNextRun(
    interval: RecurrenceInterval,
    dayOfWeek?: number,
    dayOfMonth?: number,
  ): Date {
    const now = new Date();
    if (interval === RecurrenceInterval.DAILY) {
      const d = new Date(now);
      d.setDate(d.getDate() + 1);
      d.setHours(9, 0, 0, 0);
      return d;
    }
    if (interval === RecurrenceInterval.WEEKLY) {
      const d = new Date(now);
      const targetDow = dayOfWeek ?? 1; // Monday default
      const diff = (targetDow - d.getDay() + 7) % 7 || 7;
      d.setDate(d.getDate() + diff);
      d.setHours(9, 0, 0, 0);
      return d;
    }
    // MONTHLY
    const d = new Date(now);
    const targetDom = dayOfMonth ?? d.getDate();
    d.setMonth(d.getMonth() + 1);
    d.setDate(
      Math.min(
        targetDom,
        new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate(),
      ),
    );
    d.setHours(9, 0, 0, 0);
    return d;
  }
}
