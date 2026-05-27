import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Task } from './task.entity.js';

export enum DependencyType {
  BLOCKS = 'BLOCKS',
  IS_BLOCKED_BY = 'IS_BLOCKED_BY',
  RELATES_TO = 'RELATES_TO',
}

@Entity('task_dependencies')
@Index(['taskId'])
@Index(['dependsOnTaskId'])
export class TaskDependency extends BaseEntity {
  @Column({ name: 'task_id', type: 'uuid' })
  taskId!: string;

  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id' })
  task?: Task;

  @Column({ name: 'depends_on_task_id', type: 'uuid' })
  dependsOnTaskId!: string;

  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'depends_on_task_id' })
  dependsOnTask?: Task;

  @Column({ type: 'varchar', default: 'BLOCKS' })
  type!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;
}
