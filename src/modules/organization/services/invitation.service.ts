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
        throw new Error('An invitation has already been sent to this email');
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
      const inviteUrl = `${frontendUrl}/auth/register?token=${token}`;
      await this.emailService.sendInvitationEmail(
        data.email,
        data.role,
        inviteUrl,
      );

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
