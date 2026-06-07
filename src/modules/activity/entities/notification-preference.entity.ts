import { Column, Entity, Index, ManyToOne, JoinColumn, Unique } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { User } from '../../user/entities/user.entity.js';
import { NotificationType } from './notification.entity.js';

@Entity('notification_preferences')
@Unique(['userId', 'type'])
@Index(['userId'])
export class NotificationPreference extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ type: 'enum', enum: NotificationType })
  type!: NotificationType;

  @Column({ name: 'in_app', type: 'boolean', default: true })
  inApp!: boolean;

  @Column({ name: 'email', type: 'boolean', default: true })
  email!: boolean;

  @Column({ name: 'push', type: 'boolean', default: false })
  push!: boolean;
}
