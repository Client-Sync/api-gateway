import { Entity, Column, ManyToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Project } from './project.entity.js';

export enum CustomFieldType {
  TEXT = 'TEXT',
  NUMBER = 'NUMBER',
  SELECT = 'SELECT',
  DATE = 'DATE',
}

@Entity('custom_fields')
export class CustomField extends BaseEntity {
  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({
    type: 'enum',
    enum: CustomFieldType,
    default: CustomFieldType.TEXT,
  })
  type!: CustomFieldType;

  @Column('simple-array', { nullable: true })
  options?: string[]; // Valid strings for SELECT dropdown fields

  @Column({ name: 'project_id', type: 'uuid', nullable: true })
  projectId?: string; // Nullable to support organization-wide fields

  @ManyToOne(() => Project, { nullable: true, onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project?: Project;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;
}
