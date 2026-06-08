import { AppDataSource } from '../../../config/data-source.js';
import { Sprint, SprintStatus } from '../entities/sprint.entity.js';
import { Task, TaskStatus } from '../entities/task.entity.js';
import { BaseService } from '../../../common/base/base.service.js';

export class SprintService extends BaseService {
  private sprintRepo = AppDataSource.getRepository(Sprint);
  private taskRepo = AppDataSource.getRepository(Task);

  async listByProject(projectId: string, organizationId: string) {
    return this.sprintRepo.find({
      where: { projectId, organizationId },
      order: { createdAt: 'ASC' },
    });
  }

  async getById(id: string, organizationId: string) {
    return this.sprintRepo.findOne({
      where: { id, organizationId },
    });
  }

  async create(data: {
    name: string;
    startDate?: Date;
    endDate?: Date;
    status?: SprintStatus;
    projectId: string;
    organizationId: string;
  }) {
    return this.safeExecute(async () => {
      const sprint = this.sprintRepo.create(data);
      return this.sprintRepo.save(sprint);
    }, 'SprintService.create');
  }

  async update(
    id: string,
    organizationId: string,
    data: {
      name?: string;
      startDate?: Date;
      endDate?: Date;
      status?: SprintStatus;
      goal?: string;
    },
  ) {
    return this.safeExecute(async () => {
      const sprint = await this.sprintRepo.findOne({
        where: { id, organizationId },
      });
      if (!sprint) throw new Error('Sprint not found');
      if (data.name !== undefined) sprint.name = data.name;
      if (data.startDate !== undefined) sprint.startDate = data.startDate;
      if (data.endDate !== undefined) sprint.endDate = data.endDate;
      if (data.status !== undefined) sprint.status = data.status;
      if (data.goal !== undefined) sprint.goal = data.goal;
      await this.sprintRepo.save(sprint);
      return this.sprintRepo.findOne({ where: { id } });
    }, 'SprintService.update');
  }

  async delete(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      const sprint = await this.sprintRepo.findOne({
        where: { id, organizationId },
      });
      if (!sprint) throw new Error('Sprint not found');
      await this.sprintRepo.delete({ id, organizationId });
      return true;
    }, 'SprintService.delete');
  }

  async completeSprint(
    id: string,
    organizationId: string,
    data: {
      fallbackSprintId?: string;
      fallbackAction?: string;
      targetSprintId?: string;
    },
  ) {
    return this.safeExecute(async () => {
      const sprint = await this.sprintRepo.findOne({
        where: { id, organizationId },
      });
      if (!sprint) throw new Error('Sprint not found');

      // Determine target sprint id for incomplete task migration
      const targetId = data.fallbackSprintId || data.targetSprintId;

      // Move incomplete tasks
      const incompleteTasks = await this.taskRepo.find({
        where: { sprintId: id, organizationId },
      });

      const tasksToMove = incompleteTasks.filter(
        (task) => task.status !== TaskStatus.DONE,
      );

      if (tasksToMove.length > 0) {
        if (targetId) {
          const targetSprint = await this.sprintRepo.findOne({
            where: { id: targetId, organizationId },
          });
          if (!targetSprint) throw new Error('Target sprint not found');

          for (const task of tasksToMove) {
            task.sprintId = targetId;
          }
        } else {
          // Move to backlog
          for (const task of tasksToMove) {
            (task as any).sprintId = null;
          }
        }
        await this.taskRepo.save(tasksToMove);
      }

      // Compute completed and planned points from all tasks in this sprint
      const allSprintTasks = await this.taskRepo.find({
        where: { sprintId: id, organizationId },
      });

      sprint.completedPoints = allSprintTasks
        .filter((t) => t.status === TaskStatus.DONE)
        .reduce((sum, t) => sum + (t.storyPoints || 0), 0);

      sprint.plannedPoints = allSprintTasks.reduce(
        (sum, t) => sum + (t.storyPoints || 0),
        0,
      );

      sprint.status = SprintStatus.COMPLETED;
      sprint.completedAt = new Date();

      await this.sprintRepo.save(sprint);

      return sprint;
    }, 'SprintService.completeSprint');
  }

  async getBurndownData(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      const sprint = await this.sprintRepo.findOne({
        where: { id, organizationId },
      });
      if (!sprint) throw new Error('Sprint not found');

      const tasks = await this.taskRepo.find({
        where: { sprintId: id, organizationId },
      });

      const startDate = sprint.startDate
        ? new Date(sprint.startDate)
        : new Date(sprint.createdAt);
      const endDate = sprint.endDate
        ? new Date(sprint.endDate)
        : new Date(startDate.getTime() + 14 * 24 * 60 * 60 * 1000);

      // Total story points (sum)
      const totalPoints = tasks.reduce(
        (sum, t) => sum + (t.storyPoints || 1),
        0,
      );

      // Generate daily milestones
      const days = [];
      const idealBurn = [];
      const actualBurn = [];

      const totalDays = Math.max(
        1,
        Math.ceil(
          (endDate.getTime() - startDate.getTime()) / (24 * 60 * 60 * 1000),
        ),
      );

      for (let i = 0; i <= totalDays; i++) {
        const date = new Date(startDate.getTime() + i * 24 * 60 * 60 * 1000);
        const dateStr = date.toISOString().split('T')[0];
        days.push(dateStr);

        // Ideal remaining points
        const idealPoints = Math.max(
          0,
          totalPoints - (totalPoints / totalDays) * i,
        );
        idealBurn.push(parseFloat(idealPoints.toFixed(1)));

        // Actual remaining points up to this date
        const completedPoints = tasks
          .filter(
            (t) =>
              t.status === 'DONE' &&
              t.updatedAt &&
              new Date(t.updatedAt) <= date,
          )
          .reduce((sum, t) => sum + (t.storyPoints || 1), 0);

        actualBurn.push(Math.max(0, totalPoints - completedPoints));
      }

      return {
        days,
        idealBurn,
        actualBurn,
        totalPoints,
      };
    }, 'SprintService.getBurndownData');
  }
}
