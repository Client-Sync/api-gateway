import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Organization } from './organization.entity.js';

/**
 * Hashed Bearer token used to authenticate SCIM requests from identity providers
 * (Okta, Azure AD, OneLogin, etc.).
 *
 * One org can have at most one active SCIM token at a time.
 * To rotate, generate a new token — the old one is immediately revoked.
 */
@Entity('scim_tokens')
@Index(['organizationId'])
export class ScimToken extends BaseEntity {
  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization!: Organization;

  /** SHA-256 hash of the raw token — raw token is shown exactly once at generation time */
  @Column({ name: 'token_hash', type: 'varchar', length: 64, unique: true })
  tokenHash!: string;

  @Column({ name: 'last_used_at', type: 'timestamptz', nullable: true })
  lastUsedAt?: Date;

  @Column({ type: 'boolean', default: true })
  isActive!: boolean;
}
