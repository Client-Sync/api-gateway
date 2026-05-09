import { Entity, Column, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Project } from './project.entity.js';
import { User } from '../../user/entities/user.entity.js';

export enum TaskStatus {
  TODO = 'TODO',
  IN_PROGRESS = 'IN_PROGRESS',
  AWAITING_APPROVAL = 'AWAITING_APPROVAL',
  REVIEW = 'REVIEW',
  DONE = 'DONE',
}

export enum TaskPriority {
  LOW = 'LOW',
  MEDIUM = 'MEDIUM',
  HIGH = 'HIGH',
  URGENT = 'URGENT',
}

@Entity('tasks')
export class Task extends BaseEntity {
  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({
    type: 'enum',
    enum: TaskStatus,
    default: TaskStatus.TODO,
  })
  status!: TaskStatus;

  @Column({
    type: 'enum',
    enum: TaskPriority,
    default: TaskPriority.MEDIUM,
  })
  priority!: TaskPriority;

  @Column({
    name: 'estimated_hours',
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
  })
  estimatedHours!: number;

  @Column({
    name: 'logged_hours',
    type: 'decimal',
    precision: 10,
    scale: 2,
    default: 0,
  })
  loggedHours!: number;

  @Column({ name: 'is_change_request', type: 'boolean', default: false })
  isChangeRequest!: boolean;

  @Column({
    name: 'price',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  price?: number;

  @Column({ type: 'timestamptz', name: 'due_date', nullable: true })
  dueDate?: Date;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @ManyToOne(() => Project)
  @JoinColumn({ name: 'project_id', referencedColumnName: 'id' })
  project!: Project;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @Column({ name: 'assignee_id', type: 'uuid', nullable: true })
  assigneeId?: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'assignee_id', referencedColumnName: 'id' })
  assignee?: User;

  @Column({ name: 'approved_by', type: 'uuid', nullable: true })
  approvedBy?: string;

  @Column({ type: 'timestamptz', name: 'approved_at', nullable: true })
  approvedAt?: Date;

  @Column({ name: 'client_approved_name', type: 'varchar', nullable: true })
  clientApprovedName?: string;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;
}
