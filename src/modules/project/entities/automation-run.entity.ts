import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Automation } from './automation.entity.js';

export enum AutomationRunStatus {
  SUCCESS = 'SUCCESS',
  FAILED = 'FAILED',
  SKIPPED = 'SKIPPED',
}

@Entity('automation_runs')
@Index(['automationId', 'createdAt'])
@Index(['taskId', 'createdAt'])
export class AutomationRun extends BaseEntity {
  @Column({ name: 'automation_id', type: 'uuid' })
  automationId!: string;

  @ManyToOne(() => Automation, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'automation_id' })
  automation?: Automation;

  @Column({ name: 'task_id', type: 'uuid' })
  taskId!: string;

  @Column({ name: 'trigger_type', type: 'varchar', length: 100 })
  triggerType!: string;

  @Column({ name: 'action_type', type: 'varchar', length: 100 })
  actionType!: string;

  @Column({
    type: 'enum',
    enum: AutomationRunStatus,
    default: AutomationRunStatus.SUCCESS,
  })
  status!: AutomationRunStatus;

  @Column({ type: 'text', nullable: true })
  error?: string;

  @Column({ name: 'changes_applied', type: 'jsonb', nullable: true })
  changesApplied?: Record<string, { from: unknown; to: unknown }>;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;
}
