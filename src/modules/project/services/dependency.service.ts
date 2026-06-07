import { AppDataSource } from '../../../config/data-source.js';
import {
  TaskDependency,
  DependencyType,
} from '../entities/task-dependency.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
// AppDataSource is used directly for the recursive CTE query

export class DependencyService extends BaseService {
  private repo = AppDataSource.getRepository(TaskDependency);

  async listByTask(taskId: string, organizationId: string) {
    return this.safeExecute(async () => {
      return this.repo.find({
        where: { taskId, organizationId },
        relations: {
          dependsOnTask: {
            assignee: true,
          },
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

  /**
   * Uses a single recursive CTE to walk the full dependency graph in one round-trip.
   * Returns true if adding (taskId → dependsOnTaskId) would form a cycle.
   */
  private async checkForCycle(
    taskId: string,
    dependsOnTaskId: string,
    type: string,
    organizationId: string,
  ): Promise<boolean> {
    // Determine which direction to walk: if we're adding A BLOCKS B,
    // a cycle exists if B already (directly or transitively) BLOCKS A.
    const startNode = type === DependencyType.BLOCKS ? dependsOnTaskId : taskId;
    const targetNode =
      type === DependencyType.BLOCKS ? taskId : dependsOnTaskId;

    const result = await AppDataSource.query(
      `
      WITH RECURSIVE reachable AS (
        SELECT depends_on_task_id AS next_id
        FROM task_dependencies
        WHERE task_id = $1
          AND type = $2
          AND organization_id = $3
          AND deleted_at IS NULL

        UNION

        SELECT td.depends_on_task_id
        FROM task_dependencies td
        INNER JOIN reachable r ON td.task_id = r.next_id
        WHERE td.type = $2
          AND td.organization_id = $3
          AND td.deleted_at IS NULL
      )
      SELECT 1 FROM reachable WHERE next_id = $4 LIMIT 1
      `,
      [startNode, type, organizationId, targetNode],
    );

    return result.length > 0;
  }
}
