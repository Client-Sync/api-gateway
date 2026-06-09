import { Entity, Column, ManyToOne, JoinColumn, OneToMany } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Organization } from '../../organization/entities/organization.entity.js';
import { User } from '../../user/entities/user.entity.js';
import { ProjectMember } from './project-member.entity.js';

export enum ProjectStatus {
  PLANNED = 'PLANNED',
  IN_PROGRESS = 'IN_PROGRESS',
  COMPLETED = 'COMPLETED',
  ON_HOLD = 'ON_HOLD',
}

export enum ProjectBillingType {
  FIXED = 'FIXED',
  HOURLY = 'HOURLY',
}

@Entity('projects')
export class Project extends BaseEntity {
  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({
    type: 'enum',
    enum: ProjectStatus,
    default: ProjectStatus.PLANNED,
  })
  status!: ProjectStatus;

  @Column({
    name: 'budget',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  budget?: number;

  @Column({
    name: 'billing_type',
    type: 'enum',
    enum: ProjectBillingType,
    default: ProjectBillingType.FIXED,
  })
  billingType!: ProjectBillingType;

  @Column({
    name: 'hourly_rate',
    type: 'decimal',
    precision: 10,
    scale: 2,
    nullable: true,
  })
  hourlyRate?: number;

  @Column({ name: 'is_private', type: 'boolean', default: false })
  isPrivate!: boolean;

  @Column({ name: 'allow_public_sharing', type: 'boolean', default: false })
  allowPublicSharing!: boolean;

  @Column({ name: 'is_archived', type: 'boolean', default: false })
  isArchived!: boolean;

  @Column({ name: 'archived_at', type: 'timestamp', nullable: true })
  archivedAt?: Date;

  @Column({ name: 'start_date', type: 'timestamp', nullable: true })
  startDate?: Date;

  @Column({ name: 'target_end_date', type: 'timestamp', nullable: true })
  targetEndDate?: Date;

  @Column({ type: 'varchar', length: 100, nullable: true })
  category?: string;

  @Column({ type: 'varchar', nullable: true })
  healthOverride!: string | null;

  @Column({ name: 'project_key', type: 'varchar', length: 10, nullable: true })
  projectKey?: string;

  @Column({ name: 'auto_archive_days', type: 'int', default: 0 })
  autoArchiveDays!: number;

  @Column({ name: 'client_id', type: 'uuid', nullable: true })
  clientId?: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization)
  @JoinColumn({ name: 'organization_id' })
  organization!: Organization;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'created_by' })
  creator!: User;

  @OneToMany(() => ProjectMember, (member) => member.project)
  members!: ProjectMember[];
}
