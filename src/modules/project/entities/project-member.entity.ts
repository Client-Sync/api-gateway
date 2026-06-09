import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { User } from '../../user/entities/user.entity.js';

export enum ProjectRole {
  PROJECT_ADMIN = 'PROJECT_ADMIN',
  PROJECT_CONTRIBUTOR = 'PROJECT_CONTRIBUTOR',
  PROJECT_VIEWER = 'PROJECT_VIEWER',
}

@Entity('project_members')
@Index(['projectId', 'organizationId'])
@Index(['userId', 'organizationId'])
export class ProjectMember extends BaseEntity {
  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @ManyToOne('Project', { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  project!: any;

  @Column({ name: 'user_id', type: 'uuid' })
  userId!: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user!: User;

  @Column({
    type: 'enum',
    enum: ProjectRole,
    default: ProjectRole.PROJECT_VIEWER,
  })
  role!: ProjectRole;

  @Column({ name: 'is_starred', type: 'boolean', default: false })
  isStarred!: boolean;
}
