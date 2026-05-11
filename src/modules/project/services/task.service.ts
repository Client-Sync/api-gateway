import { AppDataSource } from '../../../config/data-source.js';
import { Task, TaskStatus } from '../entities/task.entity.js';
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

export class TaskService extends BaseService {
  private repo = AppDataSource.getRepository(Task);
  private activityService = new ActivityService();
  private notificationService = new NotificationService();
  private emailService = new EmailService();
  private userRepo = AppDataSource.getRepository(User);
  private projectRepo = AppDataSource.getRepository(Project);
  private projectMemberRepo = AppDataSource.getRepository('ProjectMember');

  async listByProject(projectId: string, organizationId: string) {
    const tasks = await this.repo.find({
      where: { projectId, organizationId },
      relations: ['assignee'],
      order: { createdAt: 'DESC' },
    });
    return tasks.map((task) => ({
      ...task,
      description: task.description
        ? cryptoUtils.decrypt(task.description, env.encryptionSecret)
        : task.description,
    }));
  }

  async listPublicByProject(projectId: string, slug: string) {
    const projectRepo = AppDataSource.getRepository(Project);
    const project = await projectRepo.findOne({
      where: { id: projectId, organization: { slug } },
      relations: ['organization'],
    });
    if (!project) return [];
    const tasks = await this.repo.find({
      where: { projectId, organizationId: project.organizationId },
      select: ['id', 'name', 'description', 'status', 'dueDate', 'createdAt'],
      order: { createdAt: 'DESC' },
    });
    return tasks.map((task) => ({
      ...task,
      description: task.description
        ? cryptoUtils.decrypt(task.description, env.encryptionSecret)
        : task.description,
    }));
  }

  async createTask(data: any) {
    return this.safeExecute(async () => {
      const project = await this.projectRepo.findOne({
        where: { id: data.projectId, organizationId: data.organizationId },
      });
      if (!project) throw new Error('Project not found');

      if (data.assigneeId) {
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
            where: { projectId: data.projectId, userId: data.assigneeId },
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

      const task = this.repo.create(data);
      const saved = await this.repo.save(task);

      await this.activityService.log({
        organizationId: data.organizationId,
        userId: data.createdBy,
        action: 'TASK_CREATED',
        resourceType: 'PROJECT',
        resourceId: data.projectId,
        metadata: { taskName: (saved as unknown as Task).name },
      });

      if (data.assigneeId) {
        await this.notificationService.create({
          userId: data.assigneeId,
          organizationId: data.organizationId,
          type: NotificationType.TASK_ASSIGNED,
          message: `You have been assigned a new task: ${(saved as unknown as Task).name}`,
          data: {
            projectId: data.projectId,
            taskId: (saved as unknown as Task).id,
          },
        });

        const assignee = await this.userRepo.findOneBy({ id: data.assigneeId });
        const project = await this.projectRepo.findOneBy({
          id: data.projectId,
        });

        if (assignee && project) {
          await this.emailService.sendTaskAssignedEmail(
            assignee.email,
            assignee.name,
            (saved as unknown as Task).name,
            project.name,
          );
        }
      }

      return saved;
    }, 'TaskService.createTask');
  }

  async updateTask(id: string, organizationId: string, data: any) {
    return this.safeExecute(async () => {
      const task = await this.repo.findOne({ where: { id, organizationId } });
      if (!task) throw new Error('Task not found');

      if (data.assigneeId && data.assigneeId !== task.assigneeId) {
        const project = await this.projectRepo.findOneBy({
          id: task.projectId,
        });
        if (project?.isPrivate) {
          const isProjectMember = await this.projectMemberRepo.findOne({
            where: { projectId: task.projectId, userId: data.assigneeId },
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

      await this.repo.update({ id, organizationId }, data);
      const updated = await this.repo.findOne({
        where: { id, organizationId },
        relations: ['assignee'],
      });
      if (updated?.description) {
        updated.description = cryptoUtils.decrypt(
          updated.description,
          env.encryptionSecret,
        );
      }
      return updated;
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

      return this.repo.findOne({ where: { id, organizationId } });
    }, 'TaskService.rejectTask');
  }

  async deleteTask(id: string, organizationId: string, userId: string) {
    return this.safeExecute(async () => {
      const task = await this.repo.findOne({ where: { id, organizationId } });
      if (!task) return null;

      await this.repo.delete({ id, organizationId });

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
}
