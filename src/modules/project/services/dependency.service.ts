import { AppDataSource } from '../../../config/data-source.js';
import {
  TaskDependency,
  DependencyType,
} from '../entities/task-dependency.entity.js';
import { BaseService } from '../../../common/base/base.service.js';

export class DependencyService extends BaseService {
  private repo = AppDataSource.getRepository(TaskDependency);

  async listByTask(taskId: string, organizationId: string) {
    return this.safeExecute(async () => {
      return this.repo.find({
        where: { taskId, organizationId },
        relations: {
          dependsOnTask: {
            assignee: true
          }
        } as any,
      });
    }, 'DependencyService.listByTask');
  }

  async create(data: {
    taskId: string;
    dependsOnTaskId: string;
    type: string;
    organizationId: string;
  }) {
    return this.safeExecute(async () => {
      if (data.taskId === data.dependsOnTaskId) {
        throw new Error('A task cannot depend on itself');
      }

      // Check for existing identical dependency
      const existing = await this.repo.findOne({
        where: {
          taskId: data.taskId,
          dependsOnTaskId: data.dependsOnTaskId,
          type: data.type,
          organizationId: data.organizationId,
        },
      });
      if (existing) return existing;

      // Cycle detection: If this is a blocking/blocked dependency, ensure it does not create a cycle
      if (
        data.type === DependencyType.BLOCKS ||
        data.type === DependencyType.IS_BLOCKED_BY
      ) {
        const isCycle = await this.checkForCycle(
          data.taskId,
          data.dependsOnTaskId,
          data.type,
          data.organizationId,
        );
        if (isCycle) {
          throw new Error(
            'Circular dependency detected: this association would create a cycle',
          );
        }
      }

      const dependency = this.repo.create(data);
      const saved = await this.repo.save(dependency);

      // Create inverse dependency to maintain synchronization
      const inverseType =
        data.type === DependencyType.BLOCKS
          ? DependencyType.IS_BLOCKED_BY
          : data.type === DependencyType.IS_BLOCKED_BY
            ? DependencyType.BLOCKS
            : DependencyType.RELATES_TO;

      const existingInverse = await this.repo.findOne({
        where: {
          taskId: data.dependsOnTaskId,
          dependsOnTaskId: data.taskId,
          type: inverseType,
          organizationId: data.organizationId,
        },
      });
      if (!existingInverse) {
        const inverseDependency = this.repo.create({
          taskId: data.dependsOnTaskId,
          dependsOnTaskId: data.taskId,
          type: inverseType,
          organizationId: data.organizationId,
        });
        await this.repo.save(inverseDependency);
      }

      return saved;
    }, 'DependencyService.create');
  }

  async delete(id: string, organizationId: string) {
    return this.safeExecute(async () => {
      const dependency = await this.repo.findOne({
        where: { id, organizationId },
      });
      if (!dependency) throw new Error('Dependency not found');

      const inverseType =
        dependency.type === DependencyType.BLOCKS
          ? DependencyType.IS_BLOCKED_BY
          : dependency.type === DependencyType.IS_BLOCKED_BY
            ? DependencyType.BLOCKS
            : DependencyType.RELATES_TO;

      await this.repo.delete({ id });
      await this.repo.delete({
        taskId: dependency.dependsOnTaskId,
        dependsOnTaskId: dependency.taskId,
        type: inverseType,
        organizationId,
      });

      return { success: true };
    }, 'DependencyService.delete');
  }

  private async checkForCycle(
    taskId: string,
    dependsOnTaskId: string,
    type: string,
    organizationId: string,
  ): Promise<boolean> {
    const visited = new Set<string>();

    const dfs = async (
      currentTaskId: string,
      targetTaskId: string,
    ): Promise<boolean> => {
      if (currentTaskId === targetTaskId) return true;
      if (visited.has(currentTaskId)) return false;
      visited.add(currentTaskId);

      // Find what this current task blocks or depends on
      const currentDeps = await this.repo.find({
        where: { taskId: currentTaskId, type, organizationId },
      });

      for (const dep of currentDeps) {
        const pathExists = await dfs(dep.dependsOnTaskId, targetTaskId);
        if (pathExists) return true;
      }
      return false;
    };

    // If active is BLOCKS: does dependsOnTaskId eventually block taskId? (path from dependsOnTaskId to taskId)
    // If active is IS_BLOCKED_BY: does taskId eventually block dependsOnTaskId? (path from taskId to dependsOnTaskId)
    if (type === DependencyType.BLOCKS) {
      return dfs(dependsOnTaskId, taskId);
    } else {
      return dfs(taskId, dependsOnTaskId);
    }
  }
}
