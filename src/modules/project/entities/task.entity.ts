import {
  Entity,
  Column,
  ManyToOne,
  JoinColumn,
  OneToMany,
  Index,
} from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Project } from './project.entity.js';
import { User } from '../../user/entities/user.entity.js';
import { Sprint } from './sprint.entity.js';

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

export enum TaskType {
  TASK = 'TASK',
  BUG = 'BUG',
  FEATURE = 'FEATURE',
  STORY = 'STORY',
  EPIC = 'EPIC',
}

@Entity('tasks')
@Index(['projectId', 'organizationId'])
@Index(['assigneeId'])
@Index(['sprintId'])
@Index(['parentTaskId'])
@Index(['organizationId', 'status'])
@Index(['projectId', 'dueDate'])
export class Task extends BaseEntity {
  @Column({
    name: 'task_type',
    type: 'enum',
    enum: TaskType,
    default: TaskType.TASK,
  })
  taskType!: TaskType;

  @Column({ name: 'parent_task_id', type: 'uuid', nullable: true })
  parentTaskId?: string;

  @ManyToOne(() => Task, (task) => task.subtasks, {
    nullable: true,
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'parent_task_id' })
  parentTask?: Task;

  @OneToMany(() => Task, (task) => task.parentTask)
  subtasks?: Task[];

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder!: number;

  @Column({ name: 'start_date', type: 'timestamptz', nullable: true })
  startDate?: Date;

  @Column({ name: 'story_points', type: 'int', nullable: true })
  storyPoints?: number;

  @Column({ name: 'task_number', type: 'int', nullable: true })
  taskNumber?: number;

  @Column({ name: 'task_key', type: 'varchar', length: 20, nullable: true })
  taskKey?: string;

  @Column({ name: 'is_archived', type: 'boolean', default: false })
  isArchived!: boolean;

  @Column({ name: 'sprint_id', type: 'uuid', nullable: true })
  sprintId?: string;

  @ManyToOne(() => Sprint, (sprint) => sprint.tasks, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({ name: 'sprint_id' })
  sprint?: Sprint;

  @Column('simple-array', { name: 'watcher_ids', nullable: true })
  watcherIds?: string[];

  @Column('simple-array', { name: 'assignee_ids', nullable: true })
  assigneeIds?: string[];

  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ name: 'description_json', type: 'jsonb', nullable: true })
  descriptionJson?: Record<string, any>;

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

  @Column({ name: 'milestone_id', type: 'uuid', nullable: true })
  milestoneId?: string;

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

  assignees?: User[];

  @Column({ name: 'approved_by', type: 'uuid', nullable: true })
  approvedBy?: string;

  @Column({ type: 'timestamptz', name: 'approved_at', nullable: true })
  approvedAt?: Date;

  @Column({ name: 'client_approved_name', type: 'varchar', nullable: true })
  clientApprovedName?: string;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;
}
