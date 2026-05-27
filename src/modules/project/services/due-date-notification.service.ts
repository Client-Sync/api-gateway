import { AppDataSource } from '../../../config/data-source.js';
import { Task } from '../entities/task.entity.js';
import { NotificationService } from '../../activity/services/notification.service.js';
import { NotificationType } from '../../activity/entities/notification.entity.js';
import { Logger } from '../../../common/logger/logger.js';
import { getIO } from '../../../config/socket.js';

export class DueDateNotificationService {
  private notificationService = new NotificationService();

  async checkDueDates() {
    try {
      Logger.info('[Scheduler] Checking for tasks due in 24 hours...');
      const taskRepo = AppDataSource.getRepository(Task);

      const now = new Date();
      const targetTimeStart = new Date(now.getTime() + 23 * 60 * 60 * 1000); // 23h from now
      const targetTimeEnd = new Date(now.getTime() + 25 * 60 * 60 * 1000); // 25h from now

      // Find tasks due in roughly 24 hours (between 23 and 25 hours from now)
      const tasks = await taskRepo
        .createQueryBuilder('task')
        .where('task.dueDate >= :start AND task.dueDate <= :end', {
          start: targetTimeStart,
          end: targetTimeEnd,
        })
        .andWhere('task.status != :done', { done: 'DONE' })
        .andWhere('task.assigneeId IS NOT NULL')
        .getMany();

      Logger.info(`[Scheduler] Found ${tasks.length} tasks due in 24 hours.`);

      for (const task of tasks) {
        if (!task.assigneeId) continue;

        const message = `Reminder: Task "${task.name}" is due in 24 hours.`;
        await this.notificationService.create({
          userId: task.assigneeId,
          organizationId: task.organizationId,
          type: NotificationType.SYSTEM,
          message,
          data: {
            projectId: task.projectId,
            taskId: task.id,
          },
        });

        // Emit live Socket.io alert to the organization room
        try {
          const io = getIO();
          io.to(`org:${task.organizationId}`).emit('due_date_alert', {
            taskId: task.id,
            userId: task.assigneeId,
            message,
          });
          Logger.info(
            `[Scheduler] Emitted live socket alert for task ${task.id} to user ${task.assigneeId}`,
          );
        } catch (socketErr) {
          // Ignore socket error if it's not initialized
        }
      }
    } catch (err) {
      Logger.error('[Scheduler] Error running due date scheduler:', err);
    }
  }

  startScheduler() {
    // Run immediately on startup, then every hour
    // Wait a brief 10 seconds before running first check to let socket.io boot completely
    setTimeout(() => {
      this.checkDueDates();
    }, 10000);

    // 1 hour = 3600000 ms
    setInterval(() => {
      this.checkDueDates();
    }, 3600000);
    Logger.info(
      '[Scheduler] Due date notification scheduler registered successfully.',
    );
  }
}
