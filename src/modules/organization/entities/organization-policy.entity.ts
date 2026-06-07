import { Entity, Column, OneToOne, JoinColumn } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Organization } from './organization.entity.js';

@Entity('organization_policies')
export class OrganizationPolicy extends BaseEntity {
  @Column({ name: 'organization_id', type: 'uuid', unique: true })
  organizationId!: string;

  @OneToOne(() => Organization)
  @JoinColumn({ name: 'organization_id' })
  organization!: Organization;

  /** When true, all members must have 2FA enabled to access the org */
  @Column({ name: 'require_mfa', type: 'boolean', default: false })
  requireMfa!: boolean;

  /** Minimum password length (0 = use system default) */
  @Column({ name: 'min_password_length', type: 'int', default: 8 })
  minPasswordLength!: number;

  /** Session timeout in minutes (0 = no forced timeout) */
  @Column({ name: 'session_timeout_minutes', type: 'int', default: 0 })
  sessionTimeoutMinutes!: number;

  /** Allowed IP ranges (CIDR) — empty array = all IPs allowed */
  @Column({ name: 'allowed_ip_ranges', type: 'jsonb', default: [] })
  allowedIpRanges!: string[];
}
