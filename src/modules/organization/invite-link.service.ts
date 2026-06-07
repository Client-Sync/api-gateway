import { randomUUID } from 'node:crypto';
import { addDays, isBefore } from 'date-fns';
import { IsNull } from 'typeorm';
import { BaseService } from '../../common/base/base.service.js';
import { AppError } from '../../common/exceptions/app-error.js';
import { AppDataSource } from '../../config/data-source.js';
import { InviteLink } from './entities/invite-link.entity.js';
import {
  OrganizationMember,
  MemberStatus,
} from './entities/organization-member.entity.js';
import { Role } from './entities/role.entity.js';
import { UserRole } from './entities/user-role.entity.js';

export class InviteLinkService extends BaseService {
  private repo = AppDataSource.getRepository(InviteLink);

  generateInviteLink = (
    orgId: string,
    roleId: string,
    createdById: string,
    maxUsages: number | null = null,
  ) =>
    this.safeExecute(async () => {
      const roleRepo = AppDataSource.getRepository(Role);
      const role = await roleRepo.findOne({
        where: { id: roleId, organizationId: orgId },
      });
      if (!role) {
        throw new AppError('Role not found in this organization', 404);
      }

      // Deactivate any previously active link for this org
      await this.repo.update(
        { organizationId: orgId, isActive: true },
        { isActive: false },
      );

      const link = this.repo.create({
        token: randomUUID(),
        organizationId: orgId,
        roleId,
        createdById,
        isActive: true,
        expiresAt: addDays(new Date(), 7),
        usageCount: 0,
        maxUsages,
      });

      return this.repo.save(link);
    }, 'InviteLinkService.generateInviteLink');

  getInviteLink = (orgId: string) =>
    this.safeExecute(async () => {
      const link = await this.repo.findOne({
        where: { organizationId: orgId, isActive: true },
        relations: { createdBy: true } as any,
        order: { createdAt: 'DESC' },
      });

      if (!link) {
        throw new AppError('No active invite link found', 404);
      }

      // Auto-expire if past expiry date
      if (isBefore(link.expiresAt, new Date())) {
        link.isActive = false;
        await this.repo.save(link);
        throw new AppError('Invite link has expired', 410);
      }

      return link;
    }, 'InviteLinkService.getInviteLink');

  revokeInviteLink = (orgId: string) =>
    this.safeExecute(async () => {
      const result = await this.repo.update(
        { organizationId: orgId, isActive: true },
        { isActive: false },
      );

      if (result.affected === 0) {
        throw new AppError('No active invite link to revoke', 404);
      }
    }, 'InviteLinkService.revokeInviteLink');

  acceptInviteLink = (token: string, userId: string) =>
    this.safeExecute(async () => {
      const link = await this.repo.findOne({ where: { token } });

      if (!link) {
        throw new AppError('Invalid invite link', 404);
      }
      if (!link.isActive) {
        throw new AppError('This invite link has been revoked', 410);
      }
      if (isBefore(link.expiresAt, new Date())) {
        link.isActive = false;
        await this.repo.save(link);
        throw new AppError('This invite link has expired', 410);
      }
      if (link.maxUsages !== null && link.usageCount >= link.maxUsages) {
        throw new AppError(
          'This invite link has reached its maximum number of uses',
          410,
        );
      }

      const memberRepo = AppDataSource.getRepository(OrganizationMember);
      const existingMember = await memberRepo.findOne({
        where: { userId, organizationId: link.organizationId },
        withDeleted: true,
      });

      if (existingMember && !existingMember.deletedAt) {
        throw new AppError(
          'You are already a member of this organization',
          409,
        );
      }

      const queryRunner = AppDataSource.createQueryRunner();
      await queryRunner.connect();
      await queryRunner.startTransaction();

      try {
        const txMemberRepo =
          queryRunner.manager.getRepository(OrganizationMember);
        const txUserRoleRepo = queryRunner.manager.getRepository(UserRole);
        const roleRepo = queryRunner.manager.getRepository(Role);

        let savedMember: OrganizationMember;

        if (existingMember) {
          await txMemberRepo.recover(existingMember);
          existingMember.status = MemberStatus.ACTIVE;
          savedMember = await txMemberRepo.save(existingMember);
          // Remove stale role rows that would violate the unique constraint on re-assign
          await txUserRoleRepo.delete({
            userId,
            organizationId: link.organizationId,
          });
        } else {
          savedMember = await txMemberRepo.save(
            txMemberRepo.create({
              userId,
              organizationId: link.organizationId,
              status: MemberStatus.ACTIVE,
            }),
          );
        }

        // Resolve role — prefer org-specific, fall back to system role with same id
        const role =
          (await roleRepo.findOne({
            where: { id: link.roleId, organizationId: link.organizationId },
          })) ??
          (await roleRepo.findOne({
            where: { id: link.roleId, organizationId: IsNull() },
          }));

        if (role) {
          await txUserRoleRepo.save(
            txUserRoleRepo.create({
              userId,
              roleId: role.id,
              organizationId: link.organizationId,
              memberId: savedMember.id,
            }),
          );
        }

        // Increment usage count
        await queryRunner.manager
          .getRepository(InviteLink)
          .increment({ id: link.id }, 'usageCount', 1);

        // Auto-deactivate if max usages now reached
        if (link.maxUsages !== null && link.usageCount + 1 >= link.maxUsages) {
          await queryRunner.manager
            .getRepository(InviteLink)
            .update({ id: link.id }, { isActive: false });
        }

        await queryRunner.commitTransaction();

        // Non-fatal Stripe seat sync
        try {
          const { StripeService } =
            await import('./services/stripe.service.js');
          const stripeService = new StripeService();
          await stripeService.syncQuantity(link.organizationId);
        } catch (syncErr) {
          this.logger.error(
            'Failed to sync Stripe quantity after invite-link accept:',
            syncErr,
          );
        }

        return savedMember;
      } catch (err) {
        await queryRunner.rollbackTransaction();
        throw err;
      } finally {
        await queryRunner.release();
      }
    }, 'InviteLinkService.acceptInviteLink');
}
