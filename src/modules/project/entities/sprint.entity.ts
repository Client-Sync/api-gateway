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
import { Task } from './task.entity.js';

export enum SprintStatus {
  PLANNED = 'PLANNED',
  ACTIVE = 'ACTIVE',
  COMPLETED = 'COMPLETED',
}

@Entity('sprints')
@Index(['projectId', 'organizationId'])
export class Sprint extends BaseEntity {
  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ name: 'start_date', type: 'timestamptz', nullable: true })
  startDate?: Date;

  @Column({ name: 'end_date', type: 'timestamptz', nullable: true })
  endDate?: Date;

  @Column({
    type: 'enum',
    enum: SprintStatus,
    default: SprintStatus.PLANNED,
  })
  status!: SprintStatus;

  @Column({ type: 'text', nullable: true })
  goal?: string;

  @Column({ name: 'planned_points', type: 'int', default: 0 })
  plannedPoints!: number;

  @Column({ name: 'completed_points', type: 'int', default: 0 })
  completedPoints!: number;

  @Column({ name: 'completed_at', type: 'timestamptz', nullable: true })
  completedAt?: Date;

  @Column({ type: 'text', nullable: true })
  retrospective?: string;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project?: Project;

  @OneToMany(() => Task, (task) => task.sprint)
  tasks?: Task[];

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;
}
