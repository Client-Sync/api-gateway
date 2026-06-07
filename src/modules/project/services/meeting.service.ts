import { randomUUID } from 'crypto';
import { differenceInMinutes, format, formatISO } from 'date-fns';
import {
  AccessToken,
  EgressClient,
  EncodedFileOutput,
  RoomServiceClient,
  S3Upload,
} from 'livekit-server-sdk';
import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { AppDataSource } from '../../../config/data-source.js';
import { env } from '../../../config/env.js';
import { NotificationType } from '../../activity/entities/notification.entity.js';
import { NotificationService } from '../../activity/services/notification.service.js';
import { OrganizationMember } from '../../organization/entities/organization-member.entity.js';
import { SubscriptionPlan } from '../../organization/entities/subscription.entity.js';
import { Meeting, MeetingStatus } from '../entities/meeting.entity.js';
import { ProjectMember } from '../entities/project-member.entity.js';
import { Project } from '../entities/project.entity.js';
import { ActivityService } from '../../activity/services/activity.service.js';

export const MEETING_DURATION_LIMITS: Record<SubscriptionPlan, number> = {
  [SubscriptionPlan.FREE]: 30,
  [SubscriptionPlan.STARTER]: 40,
  [SubscriptionPlan.PRO]: 0,
  [SubscriptionPlan.ENTERPRISE]: 0,
};

export class MeetingService extends BaseService {
  private repo = AppDataSource.getRepository(Meeting);
  private projectRepo = AppDataSource.getRepository(Project);
  private memberRepo = AppDataSource.getRepository(ProjectMember);
  private orgMemberRepo = AppDataSource.getRepository(OrganizationMember);
  private notificationService = new NotificationService();
  private activityService = new ActivityService();

  private getRoomClient() {
    return new RoomServiceClient(
      env.liveKit.url,
      env.liveKit.apiKey,
      env.liveKit.apiSecret,
    );
  }

  private getEgressClient() {
    return new EgressClient(
      env.liveKit.url,
      env.liveKit.apiKey,
      env.liveKit.apiSecret,
    );
  }

  private async isOrgAdmin(
    userId: string,
    organizationId: string,
  ): Promise<boolean> {
    const orgMember = await this.orgMemberRepo.findOne({
      where: { organizationId, userId },
      relations: {
        roles: {
          role: true,
        },
      } as any,
    });
    return (
      orgMember?.roles.some(
        (ur) =>
          ur.role.name === 'Owner' ||
          ur.role.name === 'Admin' ||
          ur.role.isSystem,
      ) ?? false
    );
  }

  async createMeeting(data: {
    title: string;
    description?: string;
    projectId: string;
    organizationId: string;
    createdBy: string;
    scheduledAt?: Date;
    plan: SubscriptionPlan;
    invitedUserIds?: string[];
  }) {
    if (data.invitedUserIds && data.invitedUserIds.length > 50) {
      throw new AppError('Cannot invite more than 50 users at once', 400);
    }
    return this.safeExecute(async () => {
      const project = await this.projectRepo.findOneBy({
        id: data.projectId,
        organizationId: data.organizationId,
      });
      if (!project) throw new AppError('Project not found', 404);

      const roomName = `client-sync-${data.organizationId.slice(0, 8)}-${data.projectId.slice(0, 8)}-${randomUUID().slice(0, 8)}`;
      const durationLimit = MEETING_DURATION_LIMITS[data.plan];

      const meeting = this.repo.create({
        title: data.title,
        description: data.description,
        projectId: data.projectId,
        organizationId: data.organizationId,
        createdBy: data.createdBy,
        roomName,
        durationLimit,
        status: data.scheduledAt
          ? MeetingStatus.SCHEDULED
          : MeetingStatus.ONGOING,
        scheduledAt: data.scheduledAt,
        startedAt: data.scheduledAt ? undefined : new Date(),
        attendees: [],
        invitedUserIds: data.invitedUserIds || [],
      });

      const saved = await this.repo.save(meeting);

      await this.activityService.log({
        organizationId: data.organizationId,
        userId: data.createdBy,
        action: 'MEETING_CREATED',
        resourceType: 'PROJECT',
        resourceId: data.projectId,
        metadata: {
          meetingId: saved.id,
          title: saved.title,
          scheduledAt: saved.scheduledAt,
        },
      });

      await this.notifyProjectMembers(
        data.projectId,
        data.createdBy,
        saved.id,
        data.organizationId,
        data.title,
        !data.scheduledAt,
        data.scheduledAt,
        data.invitedUserIds,
      );

      return saved;
    }, 'MeetingService.createMeeting');
  }

  async updateNotes(
    meetingId: string,
    organizationId: string,
    userId: string,
    notes: string,
  ) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOneBy({
        id: meetingId,
        organizationId,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);

      const isHost = meeting.createdBy === userId;
      const wasAttendee = meeting.attendees.some((a) => a.userId === userId);
      const isAdmin = await this.isOrgAdmin(userId, organizationId);

      if (!isHost && !wasAttendee && !isAdmin) {
        throw new AppError(
          'Only meeting participants or admins can update notes',
          403,
        );
      }

      await this.repo.update(meeting.id, { notes });
      return { success: true };
    }, 'MeetingService.updateNotes');
  }

  async generateToken(data: {
    meetingId: string;
    userId: string;
    userName: string;
    organizationId: string;
  }) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOneBy({
        id: data.meetingId,
        organizationId: data.organizationId,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);
      if (meeting.status === MeetingStatus.CANCELLED)
        throw new AppError('This meeting has been cancelled', 410);
      if (meeting.status === MeetingStatus.COMPLETED)
        throw new AppError('This meeting has already ended', 410);

      // FIX #9: Guard early joins for scheduled meetings (allow within 5 min window)
      if (meeting.status === MeetingStatus.SCHEDULED && meeting.scheduledAt) {
        const minutesUntil = differenceInMinutes(
          new Date(meeting.scheduledAt),
          new Date(),
        );
        if (minutesUntil > 5) {
          throw new AppError(
            `This meeting is scheduled for ${format(new Date(meeting.scheduledAt), 'PPpp')}. You can join 5 minutes before it starts.`,
            400,
          );
        }
      }

      // FIX #4: Enforce duration limit on join AND auto-complete
      if (meeting.durationLimit > 0 && meeting.startedAt) {
        const elapsedMinutes = differenceInMinutes(
          new Date(),
          new Date(meeting.startedAt),
        );
        if (elapsedMinutes >= meeting.durationLimit) {
          await this.repo.update(meeting.id, {
            status: MeetingStatus.COMPLETED,
            endedAt: new Date(),
          });
          throw new AppError(
            `This meeting has reached its ${meeting.durationLimit} minute duration limit and is now closed.`,
            403,
          );
        }
      }

      // Authorization: check project membership or org admin
      const isMember = await this.memberRepo.findOneBy({
        projectId: meeting.projectId,
        userId: data.userId,
        organizationId: data.organizationId,
      });

      if (!isMember) {
        const isAdmin = await this.isOrgAdmin(data.userId, data.organizationId);
        if (!isAdmin) {
          throw new AppError('You are not a member of this project', 403);
        }
      }

      // FIX #2: Enforce invite gate — if meeting has specific invitees, only they can join
      if (
        meeting.invitedUserIds?.length > 0 &&
        meeting.createdBy !== data.userId &&
        !meeting.invitedUserIds.includes(data.userId)
      ) {
        const isAdmin = await this.isOrgAdmin(data.userId, data.organizationId);
        if (!isAdmin) {
          throw new AppError('You were not invited to this meeting', 403);
        }
      }

      // FIX #7: Dynamic token TTL based on remaining meeting duration
      const durationLimit = meeting.durationLimit;
      let tokenTtl = '4h';
      if (durationLimit > 0 && meeting.startedAt) {
        const elapsedMinutes = differenceInMinutes(
          new Date(),
          new Date(meeting.startedAt),
        );
        const remainingMinutes = Math.ceil(durationLimit - elapsedMinutes) + 2;
        tokenTtl = `${Math.max(remainingMinutes, 1)}m`;
      } else if (durationLimit > 0) {
        tokenTtl = `${durationLimit + 5}m`;
      }

      const at = new AccessToken(env.liveKit.apiKey, env.liveKit.apiSecret, {
        identity: data.userId,
        name: data.userName,
        ttl: tokenTtl,
      });
      at.addGrant({
        roomJoin: true,
        room: meeting.roomName,
        canPublish: true,
        canPublishData: true,
        canSubscribe: true,
      });

      const token = await at.toJwt();

      if (meeting.status === MeetingStatus.SCHEDULED) {
        await this.repo.update(meeting.id, {
          status: MeetingStatus.ONGOING,
          startedAt: new Date(),
        });
      }

      const attendees = [...(meeting.attendees || [])];
      const existingIndex = attendees.findIndex(
        (a) => a.userId === data.userId,
      );

      if (existingIndex > -1) {
        attendees[existingIndex] = {
          ...attendees[existingIndex],
          leftAt: undefined,
          joinedAt: formatISO(new Date()),
        };
      } else {
        attendees.push({
          userId: data.userId,
          name: data.userName,
          joinedAt: formatISO(new Date()),
        });
      }

      await this.repo.update(meeting.id, { attendees });

      await this.activityService.log({
        organizationId: data.organizationId,
        userId: data.userId,
        action: 'MEETING_JOINED',
        resourceType: 'PROJECT',
        resourceId: meeting.projectId,
        metadata: { meetingId: meeting.id, title: meeting.title },
      });

      return {
        token,
        roomName: meeting.roomName,
        livekitUrl: env.liveKit.wsUrl,
        durationLimit: meeting.durationLimit,
        startedAt: meeting.startedAt,
        meeting,
      };
    }, 'MeetingService.generateToken');
  }

  async endMeeting(meetingId: string, organizationId: string, userId: string) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOneBy({
        id: meetingId,
        organizationId,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);

      // FIX #6: Allow host OR org admins to end the meeting
      const isHost = meeting.createdBy === userId;
      const isAdmin = await this.isOrgAdmin(userId, organizationId);
      if (!isHost && !isAdmin) {
        throw new AppError(
          'Only the host or an admin can end the meeting',
          403,
        );
      }

      try {
        const roomClient = this.getRoomClient();
        await roomClient.deleteRoom(meeting.roomName);
      } catch (e: any) {
        this.logger.warn(
          `LiveKit room deletion failed (room may already be empty): ${e.message}`,
        );
      }

      const attendees = (meeting.attendees || []).map((a) => ({
        ...a,
        leftAt: a.leftAt || formatISO(new Date()),
      }));

      await this.repo.update(meetingId, {
        status: MeetingStatus.COMPLETED,
        endedAt: new Date(),
        attendees,
      });

      await this.activityService.log({
        organizationId,
        userId,
        action: 'MEETING_ENDED',
        resourceType: 'PROJECT',
        resourceId: meeting.projectId,
        metadata: { meetingId, title: meeting.title },
      });

      return { success: true };
    }, 'MeetingService.endMeeting');
  }

  async cancelMeeting(
    meetingId: string,
    organizationId: string,
    userId: string,
  ) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOneBy({
        id: meetingId,
        organizationId,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);

      const isHost = meeting.createdBy === userId;
      const isAdmin = await this.isOrgAdmin(userId, organizationId);
      if (!isHost && !isAdmin) {
        throw new AppError(
          'Only the host or an admin can cancel this meeting',
          403,
        );
      }

      if (meeting.status === MeetingStatus.COMPLETED) {
        throw new AppError(
          'Cannot cancel a meeting that has already ended',
          400,
        );
      }
      if (meeting.status === MeetingStatus.ONGOING) {
        throw new AppError(
          'Cannot cancel an ongoing meeting. Use "End Meeting" instead.',
          400,
        );
      }

      await this.repo.update(meetingId, { status: MeetingStatus.CANCELLED });

      await this.activityService.log({
        organizationId,
        userId,
        action: 'MEETING_CANCELLED',
        resourceType: 'PROJECT',
        resourceId: meeting.projectId,
        metadata: { meetingId, title: meeting.title },
      });

      return { success: true };
    }, 'MeetingService.cancelMeeting');
  }

  async leaveMeeting(
    meetingId: string,
    organizationId: string,
    userId: string,
  ) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOneBy({
        id: meetingId,
        organizationId,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);

      const attendees = (meeting.attendees || []).map((a) =>
        a.userId === userId && !a.leftAt
          ? { ...a, leftAt: formatISO(new Date()) }
          : a,
      );

      const updates: Partial<Meeting> = { attendees };

      // FIX #4: Auto-complete if duration limit has been exceeded server-side
      if (
        meeting.durationLimit > 0 &&
        meeting.startedAt &&
        meeting.status === MeetingStatus.ONGOING
      ) {
        const elapsedMinutes = differenceInMinutes(
          new Date(),
          new Date(meeting.startedAt),
        );
        if (elapsedMinutes >= meeting.durationLimit) {
          updates.status = MeetingStatus.COMPLETED;
          updates.endedAt = new Date();
        }
      }

      await this.repo.update(meetingId, updates);

      await this.activityService.log({
        organizationId,
        userId,
        action: 'MEETING_LEFT',
        resourceType: 'PROJECT',
        resourceId: meeting.projectId,
        metadata: { meetingId, title: meeting.title },
      });

      return { success: true };
    }, 'MeetingService.leaveMeeting');
  }

  async startRecording(
    meetingId: string,
    organizationId: string,
    userId: string,
  ) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOneBy({
        id: meetingId,
        organizationId,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);

      const isHost = meeting.createdBy === userId;
      const isAdmin = await this.isOrgAdmin(userId, organizationId);
      if (!isHost && !isAdmin) {
        throw new AppError('Only the host or an admin can record', 403);
      }

      try {
        const egressClient = this.getEgressClient();

        // FIX #8: Use Supabase S3 storage via LiveKit EncodedFileOutput with S3Upload
        const fileName = `recordings/${organizationId}/${meeting.projectId}/${meeting.id}-${Date.now()}.mp4`;
        const s3Upload = new S3Upload({
          accessKey: env.supabase.s3.accessKeyId,
          secret: env.supabase.s3.secretAccessKey,
          bucket: env.supabase.bucket,
          region: env.supabase.s3.region,
          endpoint: env.supabase.s3.endpoint,
          forcePathStyle: true,
        });
        const fileOutput = new EncodedFileOutput({
          filepath: fileName,
          output: {
            case: 's3',
            value: s3Upload,
          },
        });

        const info = await egressClient.startRoomCompositeEgress(
          meeting.roomName,
          {
            file: fileOutput,
          },
        );

        return {
          success: true,
          egressId: info.egressId,
          fileName,
        };
      } catch (e: any) {
        const isEgressUnavailable =
          e.message?.toLowerCase().includes('egress service not found') ||
          e.message?.toLowerCase().includes('no response from servers') ||
          e.message?.toLowerCase().includes('connection refused') ||
          e.message?.toLowerCase().includes('failed to connect') ||
          e.message?.toLowerCase().includes('twirp error');

        if (isEgressUnavailable) {
          return {
            success: true,
            simulated: true,
            message:
              'Recording simulated. (Requires LiveKit Cloud or Local Egress Worker)',
            egressId: `sim-${randomUUID()}`,
          };
        }
        throw new AppError(`Failed to start recording: ${e.message}`, 500);
      }
    }, 'MeetingService.startRecording');
  }

  // FIX #16: Stop recording and save the URL back to meeting.recordings
  async stopRecording(
    meetingId: string,
    organizationId: string,
    egressId: string,
  ) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOneBy({
        id: meetingId,
        organizationId,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);

      let recordingUrl: string | undefined;
      let durationSeconds = 0;

      try {
        const egressClient = this.getEgressClient();
        const info = await egressClient.stopEgress(egressId);

        // Build the public Supabase Storage URL for the recording
        if (info.fileResults && info.fileResults.length > 0) {
          const fileResult = info.fileResults[0];
          recordingUrl = `${env.supabase.url}/storage/v1/object/public/${env.supabase.bucket}/${fileResult.filename}`;
          // EgressInfo has a durationMs field in newer SDK versions
          durationSeconds = Math.round(
            Number(info.endedAt ?? 0) - Number(info.startedAt ?? 0),
          );
        }
      } catch (e: any) {
        // Simulated recording — skip egress stop
        if (!egressId.startsWith('sim-')) {
          throw new AppError(`Failed to stop recording: ${e.message}`, 500);
        }
      }

      if (recordingUrl) {
        const recordings = [
          ...(meeting.recordings || []),
          {
            url: recordingUrl,
            duration: durationSeconds,
            createdAt: formatISO(new Date()),
            egressId,
          },
        ];
        await this.repo.update(meetingId, { recordings });
      }

      return { success: true, recordingUrl };
    }, 'MeetingService.stopRecording');
  }

  // FIX #12: Paginated list
  async listByProject(
    projectId: string,
    organizationId: string,
    page = 0,
    limit = 20,
  ) {
    return this.safeExecute(async () => {
      const [meetings, total] = await this.repo.findAndCount({
        where: { projectId, organizationId },
        relations: {
          creator: true,
        } as any,
        order: { createdAt: 'DESC' },
        take: limit,
        skip: page * limit,
      });
      return { meetings, total, page, limit };
    }, 'MeetingService.listByProject');
  }

  async getById(meetingId: string, organizationId: string) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOne({
        where: { id: meetingId, organizationId },
        relations: {
          creator: true,
        } as any,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);
      return meeting;
    }, 'MeetingService.getById');
  }

  async inviteUser(
    meetingId: string,
    organizationId: string,
    inviterId: string,
    targetUserId: string,
  ) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOneBy({
        id: meetingId,
        organizationId,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);
      if (meeting.status !== MeetingStatus.ONGOING)
        throw new AppError('Can only invite to an ongoing meeting', 400);

      const member = await this.memberRepo.findOneBy({
        projectId: meeting.projectId,
        organizationId,
        userId: targetUserId,
      });
      if (!member)
        throw new AppError('User is not a member of this project', 404);

      await this.notificationService.create({
        userId: targetUserId,
        organizationId,
        type: NotificationType.MEETING_INVITATION,
        message: `You've been invited to join the ongoing meeting "${meeting.title}".`,
        data: { meetingId, projectId: meeting.projectId, isInstant: true },
      });

      return { success: true };
    }, 'MeetingService.inviteUser');
  }

  private async notifyProjectMembers(
    projectId: string,
    actorId: string,
    meetingId: string,
    organizationId: string,
    meetingTitle: string,
    isInstant: boolean,
    scheduledAt?: Date,
    invitedUserIds?: string[],
  ) {
    const members = await this.memberRepo.find({
      where: { projectId, organizationId },
    });

    const targets =
      invitedUserIds && invitedUserIds.length > 0
        ? members.filter((m) => invitedUserIds.includes(m.userId))
        : members;

    for (const m of targets) {
      if (m.userId !== actorId) {
        await this.notificationService.create({
          userId: m.userId,
          organizationId,
          type: NotificationType.MEETING_INVITATION,
          message: isInstant
            ? `A new instant meeting "${meetingTitle}" has started.`
            : `A new meeting "${meetingTitle}" has been scheduled for ${scheduledAt?.toLocaleString()}.`,
          data: {
            meetingId,
            projectId,
            isInstant,
            scheduledAt,
          },
        });
      }
    }
  }

  async updateActionItems(
    meetingId: string,
    organizationId: string,
    actionItems: Meeting['actionItems'],
  ) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOneBy({
        id: meetingId,
        organizationId,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);
      await this.repo.update({ id: meetingId }, { actionItems });
      return this.repo.findOneBy({ id: meetingId });
    }, 'MeetingService.updateActionItems');
  }

  /** Convert a meeting action item into a real Task in the same project */
  async convertActionItemToTask(
    meetingId: string,
    itemId: string,
    organizationId: string,
    createdBy: string,
  ) {
    return this.safeExecute(async () => {
      const meeting = await this.repo.findOneBy({
        id: meetingId,
        organizationId,
      });
      if (!meeting) throw new AppError('Meeting not found', 404);

      const item = meeting.actionItems.find((i) => i.id === itemId);
      if (!item) throw new AppError('Action item not found', 404);
      if (item.taskId)
        throw new AppError('Action item already converted to a task', 409);

      const { Task } = await import('../entities/task.entity.js');
      const taskRepo = AppDataSource.getRepository(Task);

      const task = taskRepo.create({
        name: item.text,
        projectId: meeting.projectId,
        organizationId,
        createdBy,
        assigneeId: item.assigneeId,
        dueDate: item.dueDate ? new Date(item.dueDate) : undefined,
        status: 'TODO' as any,
        priority: 'MEDIUM' as any,
      });
      const savedTask = await taskRepo.save(task);

      // Link action item → task
      item.taskId = savedTask.id;
      await this.repo.update(
        { id: meetingId },
        { actionItems: meeting.actionItems },
      );

      return savedTask;
    }, 'MeetingService.convertActionItemToTask');
  }
}
