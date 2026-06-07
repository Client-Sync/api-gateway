import { Entity, Column, ManyToOne, JoinColumn, Index } from 'typeorm';
import { BaseEntity } from '../../../common/base/base.entity.js';
import { Project } from './project.entity.js';
import { User } from '../../user/entities/user.entity.js';

export enum MeetingStatus {
  SCHEDULED = 'SCHEDULED',
  ONGOING = 'ONGOING',
  COMPLETED = 'COMPLETED',
  CANCELLED = 'CANCELLED',
}

@Entity('meetings')
@Index(['projectId', 'organizationId'])
export class Meeting extends BaseEntity {
  @Column({ type: 'varchar', length: 255 })
  title!: string;

  @Column({ type: 'text', nullable: true })
  description?: string;

  @Column({ name: 'project_id', type: 'uuid' })
  projectId!: string;

  @ManyToOne(() => Project, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'project_id' })
  project!: Project;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId!: string;

  @Column({ name: 'created_by', type: 'uuid' })
  createdBy!: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'created_by' })
  creator!: User;

  @Column({ name: 'room_name', type: 'varchar', length: 255, unique: true })
  roomName!: string;

  @Column({
    type: 'enum',
    enum: MeetingStatus,
    default: MeetingStatus.SCHEDULED,
  })
  status!: MeetingStatus;

  @Column({ name: 'scheduled_at', type: 'timestamp', nullable: true })
  scheduledAt?: Date;

  @Column({ name: 'started_at', type: 'timestamp', nullable: true })
  startedAt?: Date;

  @Column({ name: 'ended_at', type: 'timestamp', nullable: true })
  endedAt?: Date;

  @Column({ name: 'duration_limit', type: 'int', default: 0 })
  durationLimit!: number;

  @Column({ type: 'text', nullable: true })
  notes?: string;

  /** Pre-meeting agenda (markdown) — published to invitees before the call */
  @Column({ type: 'text', nullable: true })
  agenda?: string;

  /** Action items captured during the meeting; can be converted to tasks */
  @Column({ name: 'action_items', type: 'jsonb', default: [] })
  actionItems!: Array<{
    id: string;
    text: string;
    assigneeId?: string;
    dueDate?: string;
    taskId?: string;
    done: boolean;
  }>;

  @Column({ name: 'invited_user_ids', type: 'jsonb', default: [] })
  invitedUserIds!: string[];

  @Column({ type: 'jsonb', default: [] })
  attendees!: Array<{
    userId: string;
    name: string;
    joinedAt: string;
    leftAt?: string;
  }>;

  @Column({ type: 'jsonb', default: [] })
  recordings!: Array<{
    url: string;
    duration: number;
    createdAt: string;
    egressId?: string;
  }>;
}
