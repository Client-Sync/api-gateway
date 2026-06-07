import { Column, Entity, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { User } from '../../user/entities/user.entity.js';
import { Organization } from '../../organization/entities/organization.entity.js';

export enum NotificationType {
  MENTION = 'MENTION',
  TASK_ASSIGNED = 'TASK_ASSIGNED',
  TASK_APPROVED = 'TASK_APPROVED',
  TASK_REJECTED = 'TASK_REJECTED',
  PROJECT_INVITATION = 'PROJECT_INVITATION',
  TEAM_INVITATION = 'TEAM_INVITATION',
  MEETING_INVITATION = 'MEETING_INVITATION',
  SYSTEM = 'SYSTEM',
}

@Entity('notifications')
export class Notification extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  @Index()
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user?: User;

  @Column({ name: 'organization_id', type: 'uuid' })
  @Index()
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization?: Organization;

  @Column({
    type: 'enum',
    enum: NotificationType,
    default: NotificationType.SYSTEM,
  })
  type!: NotificationType;

  @Column({ type: 'text' })
  message!: string;

  @Column({ type: 'jsonb', nullable: true })
  data?: any;

  @Column({ name: 'is_read', type: 'boolean', default: false })
  isRead!: boolean;

  // Deep link — where clicking this notification should navigate the user.
  // Format: /dashboard/projects/:id or /dashboard/projects/:id?task=:taskId
  @Column({ name: 'action_url', type: 'varchar', length: 500, nullable: true })
  actionUrl?: string;

  // TTL — notifications older than this are auto-archived
  @Column({ name: 'expires_at', type: 'timestamptz', nullable: true })
  expiresAt?: Date;
}
