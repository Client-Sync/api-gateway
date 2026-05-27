import { Entity, Column } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';

@Entity('project_templates')
export class ProjectTemplate extends BaseEntity {
  @Column({ type: 'varchar', length: 150 })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @Column({ type: 'jsonb' })
  structureData!: {
    tasks: Array<{
      name: string;
      description?: string;
      status: string;
      priority: string;
      taskType: string;
      storyPoints?: number;
      checklistItems?: string[];
    }>;
    category?: string;
  };
}
