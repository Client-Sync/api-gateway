import { Entity, Column, ManyToOne, JoinColumn, Index, Unique } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Project } from './project.entity.js';

export type StatusCategory = 'TODO' | 'IN_PROGRESS' | 'DONE' | 'CANCELLED';

@Entity('workflow_statuses')
@Index(['projectId', 'organizationId'])
@Unique(['projectId', 'name'])
export class WorkflowStatus extends BaseEntity {
  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ type: 'varchar', length: 7, default: '#6366f1' })
  color!: string;

  @Column({ type: 'varchar', length: 20 })
  category!: StatusCategory; // Maps to TODO, IN_PROGRESS, DONE, CANCELLED

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder!: number;

  @Column({ name: 'is_default', type: 'boolean', default: false })
  isDefault!: boolean;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project?: Project;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;
}
