import { Entity, Column, OneToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Organization } from './organization.entity.js';
import { StoragePolicy } from './plan.entity.js';

export enum SubscriptionPlan {
  FREE = 'FREE',
  STARTER = 'STARTER',
  PRO = 'PRO',
  ENTERPRISE = 'ENTERPRISE',
}

export enum SubscriptionStatus {
  ACTIVE = 'ACTIVE',
  CANCELED = 'CANCELED',
  PAST_DUE = 'PAST_DUE',
  INCOMPLETE = 'INCOMPLETE',
  TRIALING = 'TRIALING',
  PAUSED = 'PAUSED',
}

export enum SubscriptionCadence {
  MONTHLY = 'MONTHLY',
  YEARLY = 'YEARLY',
}

@Entity('subscriptions')
export class Subscription extends BaseEntity {
  @Column({
    type: 'enum',
    enum: SubscriptionPlan,
    default: SubscriptionPlan.FREE,
  })
  plan!: SubscriptionPlan;

  @Column({
    type: 'enum',
    enum: SubscriptionStatus,
    default: SubscriptionStatus.ACTIVE,
  })
  status!: SubscriptionStatus;

  @Column({
    name: 'stripe_customer_id',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  stripeCustomerId?: string;

  @Column({
    name: 'stripe_subscription_id',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  stripeSubscriptionId?: string;

  @Column({ type: 'timestamp', name: 'current_period_end', nullable: true })
  currentPeriodEnd?: Date;

  @Column({
    type: 'enum',
    enum: SubscriptionCadence,
    default: SubscriptionCadence.MONTHLY,
  })
  cadence!: SubscriptionCadence;

  @Column({ type: 'int', default: 1 })
  quantity!: number;

  @Column({ type: 'varchar', length: 10, default: 'US' })
  countryCode!: string;

  @Column({ type: 'boolean', name: 'cancel_at_period_end', default: false })
  cancelAtPeriodEnd!: boolean;

  @Column({
    name: 'storage_policy_override',
    type: 'varchar',
    length: 50,
    nullable: true,
  })
  storagePolicyOverride?: StoragePolicy;

  @Column({
    name: 'max_overage_cap_override_cents',
    type: 'int',
    nullable: true,
  })
  maxOverageCapOverrideCents?: number;

  @Column({ name: 'is_grace_expired', type: 'boolean', default: false })
  isGraceExpired!: boolean;

  @Column({ name: 'dunning_count', type: 'int', default: 0 })
  dunningCount!: number;

  @Column({ name: 'trial_duration_days', type: 'int', default: 14 })
  trialDurationDays!: number;

  @Column({ name: 'is_resource_locked', type: 'boolean', default: false })
  isResourceLocked!: boolean;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @OneToOne(() => Organization)
  @JoinColumn({ name: 'organization_id', referencedColumnName: 'id' })
  organization!: Organization;
}
