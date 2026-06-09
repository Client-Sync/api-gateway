import { Column, Entity, OneToOne } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';

@Entity('organizations')
export class Organization extends BaseEntity {
  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'varchar', length: 100, unique: true })
  slug!: string;

  @Column({ type: 'text', nullable: true })
  description!: string | null;

  @Column({ name: 'logo_url', type: 'text', nullable: true })
  logoUrl?: string;

  @Column({
    name: 'theme_color',
    type: 'varchar',
    length: 7,
    default: '#0f172a',
  })
  themeColor!: string;

  @Column({
    name: 'stripe_account_id',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  stripeAccountId?: string;

  @Column({
    name: 'stripe_connect_status',
    type: 'varchar',
    length: 50,
    default: 'PENDING',
  })
  stripeConnectStatus!: string;

  @Column({
    name: 'company_email',
    type: 'varchar',
    length: 255,
    nullable: true,
  })
  companyEmail?: string;

  @Column({ name: 'website_url', type: 'varchar', length: 255, nullable: true })
  websiteUrl?: string;

  @Column({ name: 'company_address', type: 'text', nullable: true })
  companyAddress?: string;

  @Column({ name: 'tax_id', type: 'varchar', length: 100, nullable: true })
  taxId?: string;

  @Column({ type: 'varchar', length: 50, default: 'UTC' })
  timezone!: string;

  @Column({ type: 'varchar', length: 3, default: 'USD' })
  currency!: string;

  @OneToOne('Subscription', 'organization')
  subscription!: import('../entities/subscription.entity.js').Subscription;
}
