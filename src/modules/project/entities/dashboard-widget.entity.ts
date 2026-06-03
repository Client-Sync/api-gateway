import { Entity, Column, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';

export type WidgetType =
  | 'TASK_STATUS_CHART'
  | 'TASK_PRIORITY_CHART'
  | 'OVERDUE_TASKS'
  | 'RECENT_ACTIVITY'
  | 'TIME_TRACKING_SUMMARY'
  | 'MEMBER_WORKLOAD'
  | 'SPRINT_BURNDOWN'
  | 'PROJECT_PROGRESS'
  | 'UPCOMING_DEADLINES'
  | 'CUSTOM_METRIC';

@Entity('dashboard_widgets')
@Index(['userId', 'organizationId'])
export class DashboardWidget extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @Column({ name: 'widget_type', type: 'varchar', length: 50 })
  widgetType!: WidgetType;

  @Column({ type: 'varchar', length: 255 })
  title!: string;

  // Grid position for drag-and-drop layout
  @Column({ name: 'grid_x', type: 'int', default: 0 })
  gridX!: number;

  @Column({ name: 'grid_y', type: 'int', default: 0 })
  gridY!: number;

  @Column({ name: 'grid_w', type: 'int', default: 4 })
  gridW!: number;

  @Column({ name: 'grid_h', type: 'int', default: 3 })
  gridH!: number;

  // Widget-specific configuration (filters, project scope, date range, etc.)
  @Column({ type: 'jsonb', nullable: true })
  config?: Record<string, any>;

  @Column({ name: 'is_visible', type: 'boolean', default: true })
  isVisible!: boolean;

  @Column({ name: 'sort_order', type: 'int', default: 0 })
  sortOrder!: number;
}
