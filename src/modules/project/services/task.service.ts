import { AppDataSource } from '../../../config/data-source.js';
import { Task, TaskStatus } from '../entities/task.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { ActivityService } from '../../activity/services/activity.service.js';
import { NotificationService } from '../../activity/services/notification.service.js';
import { NotificationType } from '../../activity/entities/notification.entity.js';
import { EmailService } from '../../../common/services/email.service.js';
import { User } from '../../user/entities/user.entity.js';
import { Project } from '../entities/project.entity.js';

export class TaskService extends BaseService {
  private repo = AppDataSource.getRepository(Task);
  private activityService = new ActivityService();
  private notificationService = new NotificationService();
  private emailService = new EmailService();
  private userRepo = AppDataSource.getRepository(User);
  private projectRepo = AppDataSource.getRepository(Project);

  async listByProject(projectId: string, organizationId: string) {
    return this.repo.find({
      where: { projectId, organizationId },
      relations: ['assignee'],
      order: { createdAt: 'DESC' },
    });
  }

  async listPublicByProject(projectId: string, slug: string) {
    // Verify the project belongs to the org with this slug before returning tasks
    const projectRepo = AppDataSource.getRepository(Project);
    const project = await projectRepo.findOne({
      where: { id: projectId, organization: { slug } },
      relations: ['organization'],
    });
    if (!project) return [];
    return this.repo.find({
      where: { projectId, organizationId: project.organizationId },
      select: ['id', 'name', 'description', 'status', 'dueDate', 'createdAt'],
      order: { createdAt: 'DESC' },
    });
  }

  async createTask(data: any) {
    return this.safeExecute(async () => {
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
      await this.repo.update({ id, organizationId }, data);
      return this.repo.findOne({
        where: { id, organizationId },
        relations: ['assignee'],
      });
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
