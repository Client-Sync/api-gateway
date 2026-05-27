import { Entity, Column, ManyToOne, JoinColumn, Unique, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Task } from './task.entity.js';
import { CustomField } from './custom-field.entity.js';

@Entity('custom_field_values')
@Unique(['taskId', 'customFieldId'])
@Index(['taskId'])
export class CustomFieldValue extends BaseEntity {
  @Column({ name: 'task_id', type: 'uuid' })
  taskId!: string;

  @ManyToOne(() => Task, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'task_id' })
  task?: Task;

  @Column({ name: 'custom_field_id', type: 'uuid' })
  customFieldId!: string;

  @ManyToOne(() => CustomField, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'custom_field_id' })
  customField?: CustomField;

  @Column({ type: 'text', nullable: true })
  value?: string; // Stringified field representation

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;
}
