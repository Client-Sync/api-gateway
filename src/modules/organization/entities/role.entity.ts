import { Column, Entity, ManyToOne, JoinColumn, OneToMany } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Organization } from './organization.entity.js';
// Remove direct imports of RolePermission and UserRole to avoid circular dependency in ESM
import type { RolePermission } from './role-permission.entity.js';
import type { UserRole } from './user-role.entity.js';

@Entity('roles')
export class Role extends BaseEntity {
  @Column({ type: 'text' })
  name!: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ name: 'organization_id', type: 'uuid', nullable: true })
  organizationId?: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization?: Organization;

  @Column({ name: 'is_system', type: 'boolean', default: false })
  isSystem!: boolean;

  @Column({ type: 'integer', default: 1 })
  version!: number;

  @OneToMany(
    'RolePermission',
    (permission: RolePermission) => permission.role,
    {
      cascade: true,
    },
  )
  permissions!: RolePermission[];

  @OneToMany('UserRole', (userRole: UserRole) => userRole.role)
  userRoles!: UserRole[];
}
