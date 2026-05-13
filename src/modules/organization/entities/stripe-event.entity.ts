import { Entity, Column, PrimaryColumn, CreateDateColumn } from 'typeorm';

@Entity('stripe_events')
export class StripeEvent {
  @PrimaryColumn({ type: 'varchar', length: 255 })
  id!: string;

  @Column({ type: 'varchar', length: 255 })
  type!: string;

  @CreateDateColumn({ name: 'created_at' })
  createdAt!: Date;
}
