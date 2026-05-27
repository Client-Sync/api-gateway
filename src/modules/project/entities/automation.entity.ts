import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Project } from './project.entity.js';

@Entity('automations')
@Index(['projectId', 'organizationId'])
export class Automation extends BaseEntity {
  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ name: 'trigger_type', type: 'varchar', length: 100 })
  triggerType!: string; // 'STATUS_CHANGED', 'ASSIGNEE_CHANGED', etc.

  @Column('simple-json', { name: 'trigger_config', nullable: true })
  triggerConfig?: Record<string, any>; // Conditions like status = 'REVIEW'

  @Column({ name: 'action_type', type: 'varchar', length: 100 })
  actionType!: string; // 'UPDATE_STATUS', 'UPDATE_ASSIGNEE', etc.

  @Column('simple-json', { name: 'action_config', nullable: true })
  actionConfig?: Record<string, any>; // Changes like status = 'DONE' or assignee = 'admin'

  @Column({ name: 'is_active', type: 'boolean', default: true })
  isActive!: boolean;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project?: Project;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;
}
