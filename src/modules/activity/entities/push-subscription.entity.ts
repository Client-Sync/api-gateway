import { Entity, Column, ManyToOne, JoinColumn, Index, Unique } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { User } from '../../user/entities/user.entity.js';

/**
 * Stores a browser's Web Push subscription for a user.
 * Each browser/device creates its own subscription object.
 * One user can have multiple subscriptions (phone, laptop, work PC).
 */
@Entity('push_subscriptions')
@Index(['userId'])
@Unique(['endpoint'])
export class PushSubscription extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  /** The browser-provided push endpoint URL */
  @Column({ type: 'text', unique: true })
  endpoint!: string;

  /** ECDH public key (p256dh) for payload encryption */
  @Column({ type: 'text' })
  p256dh!: string;

  /** Auth secret for payload encryption */
  @Column({ type: 'text' })
  auth!: string;

  /** User agent snippet for display in settings ("Chrome on macOS") */
  @Column({ name: 'user_agent', type: 'varchar', length: 200, nullable: true })
  userAgent?: string;
}
