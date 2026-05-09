import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  OneToMany,
  Unique,
} from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { User } from '../../user/entities/user.entity.js';
import { Organization } from './organization.entity.js';
import type { UserRole } from './user-role.entity.js';

@Entity('organization_members')
@Unique(['userId', 'organizationId'])
export class OrganizationMember extends BaseEntity {
  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization!: Organization;

  @OneToMany('UserRole', (userRole: UserRole) => userRole.member)
  roles!: UserRole[];
}
