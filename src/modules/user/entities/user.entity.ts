import { Column, Entity } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';

@Entity('users')
export class User extends BaseEntity {
  @Column({ type: 'varchar', length: 255 })
  name!: string;

  @Column({ type: 'varchar', length: 255, unique: true })
  email!: string;

  @Column({ type: 'varchar', length: 255, select: false })
  password!: string;

  @Column({ type: 'boolean', name: 'is_super_admin', default: false })
  isSuperAdmin!: boolean;

  @Column({ type: 'boolean', name: 'is_email_verified', default: false })
  isEmailVerified!: boolean;

  @Column({
    type: 'varchar',
    length: 6,
    nullable: true,
    name: 'verification_otp',
    select: false,
  })
  verificationOtp!: string | null;

  @Column({
    type: 'timestamp',
    nullable: true,
    name: 'otp_expires_at',
    select: false,
  })
  otpExpiresAt!: Date | null;

  @Column({ type: 'int', default: 0, name: 'otp_attempts', select: false })
  otpAttempts!: number;

  @Column({ type: 'boolean', default: false, name: 'is_locked' })
  isLocked!: boolean;

  @Column({
    type: 'varchar',
    length: 255,
    nullable: true,
    name: 'reset_password_token',
    select: false,
  })
  resetPasswordToken!: string | null;

  @Column({
    type: 'timestamp',
    nullable: true,
    name: 'reset_password_expires_at',
    select: false,
  })
  resetPasswordExpiresAt!: Date | null;

  @Column({ type: 'text', nullable: true })
  bio!: string | null;

  @Column({ type: 'varchar', length: 500, nullable: true, name: 'avatar_url' })
  avatarUrl!: string | null;
}
