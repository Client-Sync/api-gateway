import { Entity, Column } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';

export enum StoragePolicy {
  BLOCK = 'BLOCK',
  GRACE = 'GRACE',
  PAYG = 'PAYG',
}

@Entity('plans')
export class Plan extends BaseEntity {
  @Column({ type: 'varchar', length: 100, unique: true })
  name!: string;

  @Column({ name: 'base_price_cents', type: 'int', default: 0 })
  basePriceCents!: number;

  @Column({ name: 'included_seats', type: 'int', default: 5 })
  includedSeats!: number;

  @Column({ name: 'included_projects', type: 'int', default: 3 })
  includedProjects!: number;

  @Column({ name: 'max_archived_projects', type: 'int', default: 5 })
  maxArchivedProjects!: number;

  @Column({ name: 'included_storage_mb', type: 'int', default: 1024 })
  includedStorageMb!: number;


  @Column({ name: 'overage_seat_price_cents', type: 'int', default: 0 })
  overageSeatPriceCents!: number;

  @Column({ name: 'overage_storage_gb_price_cents', type: 'int', default: 0 })
  overageStorageGbPriceCents!: number;

  @Column({
    name: 'storage_policy',
    type: 'varchar',
    length: 50,
    default: StoragePolicy.BLOCK,
  })
  storagePolicy!: StoragePolicy;


  @Column({ name: 'grace_period_days', type: 'int', default: 7 })
  gracePeriodDays!: number;

  @Column({ name: 'max_overage_cap_cents', type: 'int', default: 0 })
  maxOverageCapCents!: number;

  @Column({ type: 'simple-array', nullable: true })
  features!: string[];
}
