import { In } from 'typeorm';
import { AppDataSource } from '../../../config/data-source.js';
import { Task } from '../entities/task.entity.js';
import { Logger } from '../../../common/logger/logger.js';
import { User } from '../../user/entities/user.entity.js';
import { TaskDependency } from '../entities/task-dependency.entity.js';

interface GanttTask {
  id: string;
  name: string;
  status: string;
  priority: string;
  startDate: string | null;
  dueDate: string | null;
  completedAt: string | null;
  assignees: string[];
  dependencies: string[];
  sprintId: string | null;
  progress: number; // 0-100
  parentId: string | null;
}

export class GanttService {
  private taskRepo = AppDataSource.getRepository(Task);

  /**
   * Get all tasks for a project formatted for Gantt chart rendering.
   */
  async getGanttData(
    projectId: string,
    organizationId: string,
  ): Promise<GanttTask[]> {
    const tasks = await this.taskRepo.find({
      where: { projectId, organizationId } as any,
      order: { sortOrder: 'ASC', createdAt: 'ASC' },
    });

    // Fetch all assignees for all tasks
    const allAssigneeIds = Array.from(
      new Set(tasks.flatMap((t) => t.assigneeIds || []).filter((id) => !!id)),
    );

    let usersMap: Record<string, User> = {};
    if (allAssigneeIds.length > 0) {
      const userRepo = AppDataSource.getRepository(User);
      const users = await userRepo.find({
        where: { id: In(allAssigneeIds) },
        select: { id: true, name: true },
      });
      usersMap = users.reduce(
        (acc, user) => {
          acc[user.id] = user;
          return acc;
        },
        {} as Record<string, User>,
      );
    }

    // Fetch all task dependencies in this organization
    const dependencyRepo = AppDataSource.getRepository(TaskDependency);
    const allDependencies = await dependencyRepo.find({
      where: { organizationId },
    });

    const dependenciesByTaskId = new Map<string, string[]>();
    for (const dep of allDependencies) {
      if (!dependenciesByTaskId.has(dep.taskId)) {
        dependenciesByTaskId.set(dep.taskId, []);
      }
      dependenciesByTaskId.get(dep.taskId)!.push(dep.dependsOnTaskId);
    }

    return tasks.map((task) => {
      const taskAssigneeIds = task.assigneeIds || [];
      const assigneeNames = taskAssigneeIds
        .map((id) => usersMap[id]?.name)
        .filter((name): name is string => !!name);

      return {
        id: task.id,
        name: task.name,
        status: task.status,
        priority: task.priority,
        startDate:
          task.startDate?.toISOString() ||
          task.createdAt?.toISOString() ||
          null,
        dueDate: task.dueDate?.toISOString() || null,
        completedAt: (task as any).completedAt?.toISOString() || null,
        assignees: assigneeNames,
        dependencies: dependenciesByTaskId.get(task.id) || [],
        sprintId: task.sprintId || null,
        progress: this.calculateProgress(task),
        parentId: task.parentTaskId || null,
      };
    });
  }

  /**
   * Update task dates from Gantt drag-and-drop.
   */
  async updateTaskDates(
    taskId: string,
    organizationId: string,
    data: { startDate?: string; dueDate?: string },
  ): Promise<void> {
    const updateData: any = {};
    if (data.startDate) updateData.startDate = new Date(data.startDate);
    if (data.dueDate) updateData.dueDate = new Date(data.dueDate);

    await this.taskRepo.update(
      { id: taskId, organizationId } as any,
      updateData,
    );
  }

  /**
   * Get critical path — tasks with dependencies that form the longest chain.
   */
  async getCriticalPath(
    projectId: string,
    organizationId: string,
  ): Promise<string[]> {
    const ganttData = await this.getGanttData(projectId, organizationId);

    // Build adjacency list
    const depMap = new Map<string, string[]>();
    for (const task of ganttData) {
      depMap.set(task.id, task.dependencies);
    }

    // Find longest path using topological sort
    const visited = new Set<string>();
    const distances = new Map<string, number>();
    const path = new Map<string, string | null>();

    for (const task of ganttData) {
      distances.set(task.id, 0);
      path.set(task.id, null);
    }

    const dfs = (taskId: string): number => {
      if (visited.has(taskId)) return distances.get(taskId) || 0;
      visited.add(taskId);

      const deps = depMap.get(taskId) || [];
      let maxDist = 0;
      let maxPredecessor: string | null = null;

      for (const dep of deps) {
        const dist = dfs(dep) + 1;
        if (dist > maxDist) {
          maxDist = dist;
          maxPredecessor = dep;
        }
      }

      distances.set(taskId, maxDist);
      path.set(taskId, maxPredecessor);
      return maxDist;
    };

    for (const task of ganttData) {
      dfs(task.id);
    }

    // Find the task with longest distance
    let endTask = '';
    let maxDist = 0;
    for (const [taskId, dist] of distances) {
      if (dist > maxDist) {
        maxDist = dist;
        endTask = taskId;
      }
    }

    // Reconstruct path
    const criticalPath: string[] = [];
    let current: string | null = endTask;
    while (current) {
      criticalPath.unshift(current);
      current = path.get(current) || null;
    }

    return criticalPath;
  }

  private calculateProgress(task: Task): number {
    const status = task.status as string;
    if (status === 'DONE' || status === 'CANCELLED') return 100;
    if (status === 'TODO' || status === 'BACKLOG') return 0;
    if (
      status === 'IN_REVIEW' ||
      status === 'REVIEW' ||
      status === 'AWAITING_APPROVAL'
    )
      return 75;
    if (status === 'IN_PROGRESS') return 50;
    return 25;
  }
}
