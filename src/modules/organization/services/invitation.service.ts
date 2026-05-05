import { AppDataSource } from '../../../config/data-source.js';
import { Invitation, InvitationStatus } from '../entities/invitation.entity.js';
import { BaseService } from '../../../common/base/base.service.js';
import { EmailService } from '../../../common/services/email.service.js';
import { cryptoUtils } from '../../../common/utils/crypto.utils.js';
import { OrganizationMember } from '../entities/organization-member.entity.js';
import { UserRole } from '../entities/user-role.entity.js';
import { Role } from '../entities/role.entity.js';
import { User } from '../../user/entities/user.entity.js';
import { env } from '../../../config/env.js';

export class InvitationService extends BaseService {
  private repo = AppDataSource.getRepository(Invitation);
  private emailService = new EmailService();

  invite = (data: {
    email: string;
    organizationId: string;
    invitedBy: string;
    role: string;
  }) =>
    this.safeExecute(async () => {
      // Check if user is already a member
      const userRepo = AppDataSource.getRepository(User);
      const memberRepo = AppDataSource.getRepository(OrganizationMember);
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

      // Check if there's already a pending invitation
      const existingInvitation = await this.repo.findOneBy({
        email: data.email,
        organizationId: data.organizationId,
        status: InvitationStatus.PENDING,
      });
      if (existingInvitation) {
        // Automatically resend instead of throwing error to improve UX
        return this.resend(existingInvitation.id, data.organizationId);
      }

      // Create invitation token
      const token = cryptoUtils.generateToken(32);
      const invitation = this.repo.create({
        ...data,
        token,
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000), // 7 days
      });

      const saved = await this.repo.save(invitation);

      // Send email
      const frontendUrl = env.frontendUrl || 'http://localhost:3000';
      const inviteUrl = `${frontendUrl}/auth/accept-invite?token=${token}&email=${encodeURIComponent(data.email)}`;

      await this.emailService.sendInvitationEmail(
        data.email,
        data.role,
        inviteUrl,
        existingUser ? existingUser.name : undefined,
      );

      // Create in-app notification for existing users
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

      // Reset status and expiry
      invitation.status = InvitationStatus.PENDING;
      invitation.expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);

      await this.repo.save(invitation);

      // Send email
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

      // Refresh in-app notification for existing users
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

        // Mark any old TEAM_INVITATION notifications for this org as read/dismissed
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
        relations: ['organization'],
      });

      if (!invitation) throw new Error('Invalid invitation token');
      if (invitation.status !== InvitationStatus.PENDING) {
        throw new Error('Invitation is no longer active');
      }
      if (invitation.expiresAt < new Date()) {
        invitation.status = InvitationStatus.EXPIRED;
        await this.repo.save(invitation);
        throw new Error('Invitation has expired');
      }

      return invitation;
    }, 'InvitationService.getByToken');

  accept = (token: string, userId: string) =>
    this.safeExecute(async () => {
      // Get invitation (inline to avoid circular safeExecute)
      const invitation = await this.repo.findOne({
        where: { token },
        relations: ['organization'],
      });
      if (!invitation) throw new Error('Invalid invitation token');
      if (invitation.status !== InvitationStatus.PENDING)
        throw new Error('Invitation no longer active');
      if (invitation.expiresAt < new Date())
        throw new Error('Invitation has expired');

      // Verify that the user accepting the invitation is the one who was invited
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
        // Create organization member
        const memberRepo =
          queryRunner.manager.getRepository(OrganizationMember);
        const member = memberRepo.create({
          userId,
          organizationId: invitation.organizationId,
        });
        const savedMember = await memberRepo.save(member);

        // Assign role if it exists
        const roleRepo = queryRunner.manager.getRepository(Role);
        const role = await roleRepo.findOneBy({ name: invitation.role });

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

        // Mark invitation as accepted
        invitation.status = InvitationStatus.ACCEPTED;
        await queryRunner.manager.save(invitation);

        await queryRunner.commitTransaction();
        return savedMember;
      } catch (err) {
        await queryRunner.rollbackTransaction();
        throw err;
      } finally {
        await queryRunner.release();
      }
    }, 'InvitationService.accept');
}
