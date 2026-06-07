import { Entity, Column } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';

@Entity('project_saved_views')
export class SavedView extends BaseEntity {
  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ type: 'varchar', length: 100 })
  name!: string;

  @Column({ name: 'view_type', type: 'varchar', length: 20 })
  viewType!: 'list' | 'board' | 'calendar' | 'timeline';

  @Column({ type: 'jsonb' })
  filters!: any; // Stores search, status, priority, assigneeId, groupBy, sortBy, sortOrder

  @Column({ name: 'is_default', type: 'boolean', default: false })
  isDefault!: boolean;

  /** true = visible to all org members on this project */
  @Column({ name: 'is_public', type: 'boolean', default: false })
  isPublic!: boolean;

  /** specific user IDs who can see this view (for targeted sharing) */
  @Column({ name: 'shared_with', type: 'jsonb', default: [] })
  sharedWith!: string[];

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;
}
