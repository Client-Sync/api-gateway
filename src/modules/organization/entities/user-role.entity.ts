import { Column, Entity, ManyToOne, JoinColumn, Unique } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { User } from '../../user/entities/user.entity.js';
import { Organization } from './organization.entity.js';
import type { Role } from './role.entity.js';
import type { OrganizationMember } from './organization-member.entity.js';

@Entity('user_roles')
@Unique(['userId', 'roleId', 'organizationId'])
export class UserRole extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'role_id', type: 'uuid' })
  roleId!: string;

  @ManyToOne('Role', (role: Role) => role.userRoles, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'role_id' })
  role!: Role;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization!: Organization;

  @Column({ name: 'member_id', type: 'uuid', nullable: true })
  memberId?: string;

  @ManyToOne(
    'OrganizationMember',
    (member: OrganizationMember) => member.roles,
    {
      onDelete: 'CASCADE',
    },
  )
  @JoinColumn({ name: 'member_id' })
  member?: OrganizationMember;
}
