import { AppDataSource } from '../../../config/data-source.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { Invitation, InvitationStatus } from '../entities/invitation.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { EmailService } from '../../../common/services/email.service.js';
import { cryptoUtils } from '../../../common/utils/crypto.utils.js';
import {
  OrganizationMember,
  MemberStatus,
} from '../entities/organization-member.entity.js';
import { UserRole } from '../entities/user-role.entity.js';
import { Role } from '../entities/role.entity.js';
import { User } from '../../user/entities/user.entity.js';
import { env } from '../../../config/env.js';
import { addDays, isBefore } from 'date-fns';
import { IsNull } from 'typeorm';
import {
  ProjectMember,
  ProjectRole,
} from '../../project/entities/project-member.entity.js';

export class InvitationService extends BaseService {
  private repo = AppDataSource.getRepository(Invitation);
  private emailService = new EmailService();

  invite = (data: {
    email: string;
    organizationId: string;
    invitedBy: string;
    role: string;
    projectIds?: string[];
  }) =>
    this.safeExecute(async () => {
      const userRepo = AppDataSource.getRepository(User);
      const memberRepo = AppDataSource.getRepository(OrganizationMember);
      const roleRepo = AppDataSource.getRepository(Role);

      // Seat limit check
      const sub = await AppDataSource.getRepository('subscriptions').findOne({
        where: { organizationId: data.organizationId },
      });
      const planName =
        (sub as any)?.status === 'ACTIVE' || (sub as any)?.status === 'TRIALING'
          ? (sub as any).plan
          : 'FREE';

      const { Plan } = await import('../entities/plan.entity.js');
      const planRepo = AppDataSource.getRepository(Plan);
      const planDetails = await planRepo.findOne({ where: { name: planName } });

      const limit = planDetails?.includedSeats ?? 5;

      if (limit < 999999) {
        const currentCount = await memberRepo.count({
          where: { organizationId: data.organizationId },
        });
        if (currentCount >= limit) {
          throw new AppError(
            `Seat limit reached for ${planName} plan (${limit} seats max). Please upgrade your subscription to invite more members.`,
            403,
          );
        }
      }

      const roleExists = await roleRepo.findOne({
        where: { name: data.role, organizationId: data.organizationId },
      });
      if (!roleExists) {
        throw new Error(
          `Role '${data.role}' does not exist in this organization.`,
        );
      }

      const existingUser = await userRepo.findOneBy({ email: data.email });

      if (existingUser) {
        const isMember = await memberRepo.findOneBy({
          userId: existingUser.id,
          organizationId: data.organizationId,
        });
        if (isMember) {
          throw new Error('User is already a member of this organization');
        }
      }

      const existingInvitation = await this.repo.findOneBy({
        email: data.email,
        organizationId: data.organizationId,
        status: InvitationStatus.PENDING,
      });
      if (existingInvitation) {
        return this.resend(existingInvitation.id, data.organizationId);
      }

      const token = cryptoUtils.generateToken(32);
      const invitation = this.repo.create({
        ...data,
        token,
        expiresAt: addDays(new Date(), 7),
      });

      const saved = await this.repo.save(invitation);

      const frontendUrl = env.frontendUrl || 'http://localhost:3000';
      const inviteUrl = `${frontendUrl}/auth/accept-invite?token=${token}&email=${encodeURIComponent(data.email)}`;

      await this.emailService.sendInvitationEmail(
        data.email,
        data.role,
        inviteUrl,
        existingUser ? existingUser.name : undefined,
      );

      if (existingUser) {
        const { NotificationService } =
          await import('../../activity/services/notification.service.js');
        const { NotificationType } =
          await import('../../activity/entities/notification.entity.js');
        const { Organization } =
          await import('../../organization/entities/organization.entity.js');

        const orgRepo = AppDataSource.getRepository(Organization);
        const organization = await orgRepo.findOneBy({
          id: data.organizationId,
        });

        const notificationService = new NotificationService();
        await notificationService.create({
          userId: existingUser.id,
          organizationId: data.organizationId,
          type: NotificationType.TEAM_INVITATION,
          message: `You have been invited to join ${organization?.name || 'a team'} as ${data.role}`,
          data: {
            token,
            email: data.email,
            organizationName: organization?.name,
            role: data.role,
          },
        });
      }

      return saved;
    }, 'InvitationService.invite');

  list = (organizationId: string) =>
    this.safeExecute(async () => {
      return this.repo.find({
        where: { organizationId },
        order: { createdAt: 'DESC' },
      });
    }, 'InvitationService.list');

  revoke = (id: string, organizationId: string) =>
    this.safeExecute(async () => {
      await this.repo.update(
        { id, organizationId },
        { status: InvitationStatus.REVOKED },
      );
    }, 'InvitationService.revoke');

  resend = (id: string, organizationId: string) =>
    this.safeExecute(async () => {
      const invitation = await this.repo.findOneBy({ id, organizationId });
      if (!invitation) throw new Error('Invitation not found');

      if (invitation.status === InvitationStatus.ACCEPTED) {
        throw new Error('Invitation has already been accepted');
      }

      invitation.status = InvitationStatus.PENDING;
      invitation.expiresAt = addDays(new Date(), 7);

      await this.repo.save(invitation);

      const frontendUrl = env.frontendUrl || 'http://localhost:3000';
      const inviteUrl = `${frontendUrl}/auth/accept-invite?token=${invitation.token}&email=${encodeURIComponent(invitation.email)}`;

      const userRepo = AppDataSource.getRepository(User);
      const existingUser = await userRepo.findOneBy({
        email: invitation.email,
      });

      await this.emailService.sendResendInvitationEmail(
        invitation.email,
        invitation.role,
        inviteUrl,
        existingUser ? existingUser.name : undefined,
      );

      if (existingUser) {
        const { NotificationService } =
          await import('../../activity/services/notification.service.js');
        const { NotificationType } =
          await import('../../activity/entities/notification.entity.js');
        const { Organization } =
          await import('../../organization/entities/organization.entity.js');
        const { Notification } =
          await import('../../activity/entities/notification.entity.js');

        const notifRepo = AppDataSource.getRepository(Notification);

        await notifRepo.update(
          {
            userId: existingUser.id,
            organizationId,
            type: NotificationType.TEAM_INVITATION,
          },
          { isRead: true },
        );

        const orgRepo = AppDataSource.getRepository(Organization);
        const organization = await orgRepo.findOneBy({ id: organizationId });

        const notificationService = new NotificationService();
        await notificationService.create({
          userId: existingUser.id,
          organizationId,
          type: NotificationType.TEAM_INVITATION,
          message: `Reminder: You have a pending invitation to join ${organization?.name || 'a team'} as ${invitation.role}`,
          data: {
            token: invitation.token,
            email: invitation.email,
            organizationName: organization?.name,
            role: invitation.role,
          },
        });
      }

      return invitation;
    }, 'InvitationService.resend');

  getByToken = (token: string) =>
    this.safeExecute(async () => {
      const invitation = await this.repo.findOne({
        where: { token },
        relations: {
          organization: true,
        } as any,
      });

      if (!invitation) throw new AppError('Invalid invitation token', 404);

      if (
        invitation.status === InvitationStatus.PENDING &&
        isBefore(invitation.expiresAt, new Date())
      ) {
        invitation.status = InvitationStatus.EXPIRED;
        await this.repo.save(invitation);
      }

      return invitation;
    }, 'InvitationService.getByToken');

  accept = (token: string, userId: string) =>
    this.safeExecute(async () => {
      const invitation = await this.repo.findOne({
        where: { token },
        relations: {
          organization: true,
        } as any,
      });
      if (!invitation) throw new Error('Invalid invitation token');
      if (invitation.status !== InvitationStatus.PENDING)
        throw new Error('Invitation no longer active');
      if (isBefore(invitation.expiresAt, new Date()))
        throw new Error('Invitation has expired');

      const userRepo = AppDataSource.getRepository(User);
      const user = await userRepo.findOneBy({ id: userId });
      if (!user) throw new Error('User not found');

      if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
        throw new Error(
          `This invitation was sent to ${invitation.email}. Please log in with that account to accept it.`,
        );
      }

      const queryRunner = AppDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();

      try {
        const memberRepo =
          queryRunner.manager.getRepository(OrganizationMember);

        // Re-invite path: restore a previously soft-deleted member rather than
        // inserting a new row (which would violate the unique(userId, orgId) constraint).
        const existingMember = await memberRepo.findOne({
          where: { userId, organizationId: invitation.organizationId },
          withDeleted: true,
        });

        let savedMember: OrganizationMember;
        if (existingMember) {
          await memberRepo.recover(existingMember);
          existingMember.status = MemberStatus.ACTIVE;
          savedMember = await memberRepo.save(existingMember);
          // Hard-delete stale UserRole rows — softDelete on the member didn't
          // cascade-delete them, so they'd cause a duplicate key on re-assign.
          await queryRunner.manager.getRepository(UserRole).delete({
            userId,
            organizationId: invitation.organizationId,
          });
        } else {
          savedMember = await memberRepo.save(
            memberRepo.create({
              userId,
              organizationId: invitation.organizationId,
            }),
          );
        }

        const roleRepo = queryRunner.manager.getRepository(Role);
        // Prefer org-specific role over system role with same name
        const role =
          (await roleRepo.findOneBy({
            name: invitation.role,
            organizationId: invitation.organizationId,
          })) ??
          (await roleRepo.findOneBy({
            name: invitation.role,
            organizationId: IsNull(),
          }));

        if (role) {
          const userRoleRepo = queryRunner.manager.getRepository(UserRole);
          const userRole = userRoleRepo.create({
            userId,
            roleId: role.id,
            organizationId: invitation.organizationId,
            memberId: savedMember.id,
          });
          await userRoleRepo.save(userRole);
        }

        if (invitation.projectIds && invitation.projectIds.length > 0) {
          const projMemberRepo =
            queryRunner.manager.getRepository(ProjectMember);
          for (const projId of invitation.projectIds) {
            const pmExists = await projMemberRepo.findOneBy({
              projectId: projId,
              userId,
            });
            if (!pmExists) {
              const projMember = projMemberRepo.create({
                projectId: projId,
                userId,
                organizationId: invitation.organizationId,
                role: ProjectRole.PROJECT_CONTRIBUTOR,
              });
              await projMemberRepo.save(projMember);
            }
          }
        }

        invitation.status = InvitationStatus.ACCEPTED;
        await queryRunner.manager.save(invitation);

        // Stamp the notification so the UI hides the "Join Team" button
        await queryRunner.query(
          `UPDATE notifications
           SET data = data || '{"invitationStatus":"ACCEPTED"}'::jsonb
           WHERE type = 'TEAM_INVITATION' AND data->>'token' = $1`,
          [token],
        );

        await queryRunner.commitTransaction();

        // Sync Stripe seat quantity now that a new member has joined
        try {
          const { StripeService } =
            await import('../services/stripe.service.js');
          const stripeService = new StripeService();
          await stripeService.syncQuantity(invitation.organizationId);
        } catch (syncErr) {
          this.logger.error(
            'Failed to sync Stripe quantity after invitation accept:',
            syncErr,
          );
          // Non-fatal — don't fail the acceptance
        }

        return savedMember;
      } catch (err) {
        await queryRunner.rollbackTransaction();
        throw err;
      } finally {
        await queryRunner.release();
      }
    }, 'InvitationService.accept');
}
