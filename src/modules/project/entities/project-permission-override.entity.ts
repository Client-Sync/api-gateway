import { Entity, Column, ManyToOne, JoinColumn, Index, Unique } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Project } from './project.entity.js';
import { OrganizationMember } from '../../organization/entities/organization-member.entity.js';

/**
 * Per-project permission overrides for a specific org member.
 *
 * Effective permissions for a user on project P =
 *   ( org_level_permissions  ∪  grantedPermissions )  ∖  deniedPermissions
 *
 * Examples:
 *   - Grant a VIEW-only member the ability to create tasks in one project:
 *       grantedPermissions: ['tasks:create']
 *   - Prevent an Admin from deleting tasks in a sensitive project:
 *       deniedPermissions: ['tasks:delete', 'tasks:*']
 */
@Entity('project_permission_overrides')
@Unique(['memberId', 'projectId'])
@Index(['projectId'])
@Index(['memberId'])
export class ProjectPermissionOverride extends BaseEntity {
  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  @Column({ name: 'member_id', type: 'uuid' })
  memberId!: string;

  @ManyToOne(() => OrganizationMember, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'member_id' })
  member!: OrganizationMember;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  /** Permissions added ON TOP of the member's org-level roles */
  @Column({ name: 'granted_permissions', type: 'jsonb', default: [] })
  grantedPermissions!: string[];

  /** Permissions explicitly removed — override org-level grants */
  @Column({ name: 'denied_permissions', type: 'jsonb', default: [] })
  deniedPermissions!: string[];
}
