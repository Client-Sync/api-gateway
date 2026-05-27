import { Entity, Column, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Task } from './task.entity.js';

export enum RecurrenceInterval {
  DAILY = 'DAILY',
  WEEKLY = 'WEEKLY',
  MONTHLY = 'MONTHLY',
}

@Entity('task_recurrences')
export class TaskRecurrence extends BaseEntity {
  @Column({ name: 'task_id', type: 'uuid' })
  taskId!: string;

  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id' })
  task!: Task;

  @Column({ type: 'enum', enum: RecurrenceInterval })
  interval!: RecurrenceInterval;

  @Column({ name: 'day_of_week', type: 'int', nullable: true })
  dayOfWeek?: number; // 0-6 for weekly

  @Column({ name: 'day_of_month', type: 'int', nullable: true })
  dayOfMonth?: number; // 1-31 for monthly

  @Column({ name: 'next_run_at', type: 'timestamptz' })
  nextRunAt!: Date;

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;
}
