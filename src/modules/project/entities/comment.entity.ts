import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Project } from './project.entity.js';
import { Task } from './task.entity.js';
import { User } from '../../user/entities/user.entity.js';

export enum CommentVisibility {
  INTERNAL = 'INTERNAL',
  PUBLIC = 'PUBLIC',
}

@Entity('comments')
@Index(['projectId', 'organizationId'])
@Index(['taskId'])
export class Comment extends BaseEntity {
  @Column({ type: 'text' })
  content!: string;

  @Column({
    type: 'enum',
    enum: CommentVisibility,
    default: CommentVisibility.PUBLIC,
  })
  visibility!: CommentVisibility;

  @Column({ name: 'is_decision', type: 'boolean', default: false })
  isDecision!: boolean;

  @Column({ type: 'jsonb', nullable: true })
  metadata?: {
    attachments?: Array<{ url: string; name: string; size: number }>;
    location?: { lat: number; lng: number };
    urls?: Array<{ url: string }>;
  };

  @Column({ name: 'is_pinned', type: 'boolean', default: false })
  isPinned!: boolean;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @ManyToOne(() => Project)
  @JoinColumn({ name: 'project_id', referencedColumnName: 'id' })
  project!: Project;

  @Column({ name: 'task_id', type: 'uuid', nullable: true })
  taskId?: string;

  @ManyToOne(() => Task)
  @JoinColumn({ name: 'task_id', referencedColumnName: 'id' })
  task?: Task;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @Column({ name: 'user_id', type: 'uuid', nullable: true })
  userId?: string;

  @ManyToOne(() => User, { nullable: true })
  @JoinColumn({ name: 'user_id', referencedColumnName: 'id' })
  user?: User;

  @Column({ name: 'client_name', type: 'varchar', nullable: true })
  clientName?: string;

  @Column({ name: 'reply_to_id', type: 'uuid', nullable: true })
  replyToId?: string;

  @ManyToOne(() => Comment, { nullable: true })
  @JoinColumn({ name: 'reply_to_id' })
  replyTo?: Comment;

  @Column({ type: 'jsonb', default: {} })
  reactions!: Record<string, string[]>;

  @Column({ name: 'deleted_for', type: 'jsonb', default: [] })
  deletedFor!: string[];

  @Column({ type: 'jsonb', default: [] })
  mentions!: string[];

  @Column({ name: 'is_edited', type: 'boolean', default: false })
  isEdited!: boolean;
}
