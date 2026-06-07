import { addDays } from 'date-fns';
import { IsNull } from 'typeorm';
import { BaseService } from '../../common/base/base.service.js';
import { AppError } from '../../common/exceptions/app-error.js';
import { EmailService } from '../../common/services/email.service.js';
import { cryptoUtils } from '../../common/utils/crypto.utils.js';
import { env } from '../../config/env.js';
import { AppDataSource } from '../../config/data-source.js';
import { Invitation, InvitationStatus } from './entities/invitation.entity.js';
import {
  OrganizationMember,
  MemberStatus,
  MemberType,
} from './entities/organization-member.entity.js';
import { Role } from './entities/role.entity.js';
import { UserRole } from './entities/user-role.entity.js';
import { User } from '../user/entities/user.entity.js';
import {
  ProjectMember,
  ProjectRole,
} from '../project/entities/project-member.entity.js';

export interface InviteGuestDto {
  email: string;
  projectIds: string[];
}

export interface UpdateGuestAccessDto {
  projectIds: string[];
}

export class GuestMemberService extends BaseService {
  private memberRepo = AppDataSource.getRepository(OrganizationMember);
  private invitationRepo = AppDataSource.getRepository(Invitation);
  private emailService = new EmailService();

  /**
   * Send a guest invitation for specific projects.
   * Guests receive the 'Guest' role (seeded as a system role) and their
   * access is restricted to the listed projectIds.
   */
  inviteGuest = (orgId: string, invitedById: string, dto: InviteGuestDto) =>
    this.safeExecute(async () => {
      if (!dto.projectIds || dto.projectIds.length === 0) {
        throw new AppError(
          'At least one project must be specified for a guest invitation',
          400,
        );
      }

      const userRepo = AppDataSource.getRepository(User);
      const roleRepo = AppDataSource.getRepository(Role);

      // Guests must not already be full members
      const existingUser = await userRepo.findOneBy({ email: dto.email });
      if (existingUser) {
        const existing = await this.memberRepo.findOneBy({
          userId: existingUser.id,
          organizationId: orgId,
        });
        if (existing?.memberType === MemberType.MEMBER) {
          throw new AppError(
            'This user is already a full member of the organization. Use project access controls to grant them project access.',
            409,
          );
        }
        if (existing?.memberType === MemberType.GUEST) {
          throw new AppError(
            'This user is already a guest of the organization. Use PATCH /guests/:memberId/access to update their project access.',
            409,
          );
        }
      }

      // Check for an existing pending invitation
      const existingInvitation = await this.invitationRepo.findOneBy({
        email: dto.email,
        organizationId: orgId,
        status: InvitationStatus.PENDING,
      });
      if (existingInvitation) {
        // Update project list and resend
        existingInvitation.projectIds = dto.projectIds;
        existingInvitation.expiresAt = addDays(new Date(), 7);
        await this.invitationRepo.save(existingInvitation);
        const frontendUrl = env.frontendUrl || 'http://localhost:3000';
        const inviteUrl = `${frontendUrl}/auth/accept-invite?token=${existingInvitation.token}&email=${encodeURIComponent(dto.email)}`;
        await this.emailService.sendInvitationEmail(
          dto.email,
          'Guest',
          inviteUrl,
          existingUser?.name,
        );
        return existingInvitation;
      }

      // Resolve the Guest role — prefer org-scoped, fall back to system role
      const guestRole =
        (await roleRepo.findOneBy({ name: 'Guest', organizationId: orgId })) ??
        (await roleRepo.findOneBy({ name: 'Guest', organizationId: IsNull() }));

      if (!guestRole) {
        throw new AppError(
          "A 'Guest' role does not exist in this organization. Please create one before inviting guests.",
          422,
        );
      }

      const token = cryptoUtils.generateToken(32);

      const invitation = this.invitationRepo.create({
        email: dto.email,
        organizationId: orgId,
        invitedBy: invitedById,
        role: 'Guest',
        projectIds: dto.projectIds,
        token,
        expiresAt: addDays(new Date(), 7),
      });

      const saved = await this.invitationRepo.save(invitation);

      const frontendUrl = env.frontendUrl || 'http://localhost:3000';
      const inviteUrl = `${frontendUrl}/auth/accept-invite?token=${token}&email=${encodeURIComponent(dto.email)}`;

      await this.emailService.sendInvitationEmail(
        dto.email,
        'Guest',
        inviteUrl,
        existingUser?.name,
      );

      // In-app notification for existing users
      if (existingUser) {
        try {
          const { NotificationService } =
            await import('../activity/services/notification.service.js');
          const { NotificationType } =
            await import('../activity/entities/notification.entity.js');
          const { Organization } =
            await import('./entities/organization.entity.js');

          const org = await AppDataSource.getRepository(Organization).findOneBy(
            { id: orgId },
          );
          const notificationService = new NotificationService();
          await notificationService.create({
            userId: existingUser.id,
            organizationId: orgId,
            type: NotificationType.TEAM_INVITATION,
            message: `You have been invited to join ${org?.name || 'a team'} as a guest`,
            data: {
              token,
              email: dto.email,
              organizationName: org?.name,
              role: 'Guest',
            },
          });
        } catch (notifErr) {
          this.logger.error(
            'GuestMemberService.inviteGuest: failed to send notification',
            notifErr,
          );
        }
      }

      return saved;
    }, 'GuestMemberService.inviteGuest');

  /**
   * Update which projects a guest member can access.
   * Syncs the guestProjectIds on the member row and reconciles
   * the project_members join table (adds new, removes stale).
   */
  updateGuestAccess = (
    orgId: string,
    memberId: string,
    dto: UpdateGuestAccessDto,
  ) =>
    this.safeExecute(async () => {
      if (!dto.projectIds || dto.projectIds.length === 0) {
        throw new AppError('projectIds must contain at least one project', 400);
      }

      const member = await this.memberRepo.findOneBy({
        id: memberId,
        organizationId: orgId,
      });
      if (!member) throw new AppError('Member not found', 404);
      if (member.memberType !== MemberType.GUEST) {
        throw new AppError(
          'This member is not a guest. Use member update endpoints instead.',
          400,
        );
      }

      const queryRunner = AppDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();

      try {
        const projMemberRepo = queryRunner.manager.getRepository(ProjectMember);

        // Remove project access that is no longer in the new list
        const currentProjectIds = member.guestProjectIds ?? [];
        const toRemove = currentProjectIds.filter(
          (id) => !dto.projectIds.includes(id),
        );
        if (toRemove.length > 0) {
          for (const projectId of toRemove) {
            await projMemberRepo.delete({
              projectId,
              userId: member.userId,
              organizationId: orgId,
            });
          }
        }

        // Add project access for newly added projects
        const toAdd = dto.projectIds.filter(
          (id) => !currentProjectIds.includes(id),
        );
        for (const projectId of toAdd) {
          const exists = await projMemberRepo.findOneBy({
            projectId,
            userId: member.userId,
            organizationId: orgId,
          });
          if (!exists) {
            await projMemberRepo.save(
              projMemberRepo.create({
                projectId,
                userId: member.userId,
                organizationId: orgId,
                role: ProjectRole.PROJECT_VIEWER,
              }),
            );
          }
        }

        member.guestProjectIds = dto.projectIds;
        const updated = await queryRunner.manager.save(
          OrganizationMember,
          member,
        );

        await queryRunner.commitTransaction();
        return updated;
      } catch (err) {
        await queryRunner.rollbackTransaction();
        throw err;
      } finally {
        await queryRunner.release();
      }
    }, 'GuestMemberService.updateGuestAccess');

  /**
   * List all GUEST-type members of an organization, with their allowed projects.
   */
  getGuestMembers = (orgId: string) =>
    this.safeExecute(async () => {
      return this.memberRepo.find({
        where: { organizationId: orgId, memberType: MemberType.GUEST },
        relations: { user: true } as any,
        order: { createdAt: 'DESC' },
      });
    }, 'GuestMemberService.getGuestMembers');

  /**
   * Promote a guest to a full MEMBER and assign them a role.
   * Clears guestProjectIds and assigns the specified roleId.
   */
  convertToFullMember = (orgId: string, memberId: string, roleId: string) =>
    this.safeExecute(async () => {
      const roleRepo = AppDataSource.getRepository(Role);

      const member = await this.memberRepo.findOneBy({
        id: memberId,
        organizationId: orgId,
      });
      if (!member) throw new AppError('Member not found', 404);
      if (member.memberType !== MemberType.GUEST) {
        throw new AppError('Member is already a full member', 400);
      }

      const role = await roleRepo.findOneBy({
        id: roleId,
        organizationId: orgId,
      });
      if (!role) throw new AppError('Role not found in this organization', 404);

      const queryRunner = AppDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();

      try {
        // Remove existing UserRole rows to avoid duplicates
        await queryRunner.manager.getRepository(UserRole).delete({
          userId: member.userId,
          organizationId: orgId,
        });

        // Assign new role
        await queryRunner.manager.save(
          queryRunner.manager.getRepository(UserRole).create({
            userId: member.userId,
            roleId: role.id,
            organizationId: orgId,
            memberId: member.id,
          }),
        );

        // Promote the member
        member.memberType = MemberType.MEMBER;
        member.guestProjectIds = null;
        const updated = await queryRunner.manager.save(
          OrganizationMember,
          member,
        );

        await queryRunner.commitTransaction();
        return updated;
      } catch (err) {
        await queryRunner.rollbackTransaction();
        throw err;
      } finally {
        await queryRunner.release();
      }
    }, 'GuestMemberService.convertToFullMember');
}
