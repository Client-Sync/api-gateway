import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { OrganizationRepository } from '../repositories/organization.repository.js';
import { RoleService } from './role.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import { UserRole } from '../entities/user-role.entity.js';
import { Role } from '../entities/role.entity.js';
import { Organization } from '../entities/organization.entity.js';
import { OrganizationMember } from '../entities/organization-member.entity.js';
import {
  Subscription,
  SubscriptionPlan,
  SubscriptionStatus,
} from '../entities/subscription.entity.js';
import { UsageCacheService } from '../../../common/services/usage-cache.service.js';

export class OrganizationService extends BaseService {
  private roleService = new RoleService();

  constructor(private readonly orgRepo = new OrganizationRepository()) {
    super();
  }

  createOrganization = (
    data: { name: string; slug: string; description?: string },
    creatorUserId: string,
  ) =>
    this.safeExecute(async () => {
      const existing = await this.orgRepo.findOrgBySlug(data.slug);
      if (existing) {
        throw new AppError('Organization slug already in use', 409);
      }

      return AppDataSource.transaction(async (manager) => {
        const org = await manager.save(manager.create(Organization, data));

        await this.roleService.seedDefaultRoles(org.id, manager);

        const ownerRole = await manager.findOne(Role, {
          where: { organizationId: org.id, name: 'Owner' },
        });

        if (!ownerRole)
          throw new AppError('Owner role not created during seeding', 500);

        const member = await manager.save(
          manager.create(OrganizationMember, {
            userId: creatorUserId,
            organizationId: org.id,
          }),
        );

        await manager.save(
          manager.create(UserRole, {
            userId: creatorUserId,
            roleId: ownerRole.id,
            organizationId: org.id,
            memberId: member.id,
          }),
        );

        // Seed default FREE subscription
        await manager.save(
          manager.create(Subscription, {
            organizationId: org.id,
            plan: SubscriptionPlan.FREE,
            status: SubscriptionStatus.ACTIVE,
          }),
        );

        return org;
      });
    }, 'OrganizationService.createOrganization');

  getUserOrganizations = (userId: string) =>
    this.safeExecute(async () => {
      return this.orgRepo.findUserOrgs(userId);
    }, 'OrganizationService.getUserOrganizations');

  getOrganizationById = (id: string) =>
    this.safeExecute(async () => {
      const org = await this.orgRepo.findOrgById(id);
      if (!org) {
        throw new AppError('Organization not found', 404);
      }
      return org;
    }, 'OrganizationService.getOrganizationById');

  updateOrganization = (
    id: string,
    data: {
      name?: string;
      slug?: string;
      description?: string | null;
      logoUrl?: string;
      themeColor?: string;
      companyEmail?: string;
      websiteUrl?: string;
      companyAddress?: string;
      taxId?: string;
      timezone?: string;
      currency?: string;
    },
  ) =>
    this.safeExecute(async () => {
      const org = await this.orgRepo.findOrgById(id);
      if (!org) {
        throw new AppError('Organization not found', 404);
      }

      const updated = await this.orgRepo.updateOrg(id, data);
      this.logger.info(`Organization updated: ${id}`);
      return updated;
    }, 'OrganizationService.updateOrganization');

  deleteOrganization = (id: string) =>
    this.safeExecute(async () => {
      const org = await this.orgRepo.findOrgById(id);
      if (!org) {
        throw new AppError('Organization not found', 404);
      }

      const { StripeService } = await import('./stripe.service.js');
      const stripeService = new StripeService();
      await stripeService.cancelSubscription(id);

      await this.orgRepo.deleteOrg(id);
      this.logger.info(`Organization deleted: ${id}`);
    }, 'OrganizationService.deleteOrganization');

  getMembers = (organizationId: string) =>
    this.safeExecute(async () => {
      return this.orgRepo.findOrgMembers(organizationId);
    }, 'OrganizationService.getMembers');

  addMember = (
    organizationId: string,
    data: { userId: string; roleId: string },
  ) =>
    this.safeExecute(async () => {
      const existing = await this.orgRepo.findMember(
        data.userId,
        organizationId,
      );
      if (existing) {
        throw new AppError(
          'User is already a member of this organization',
          409,
        );
      }

      const member = await AppDataSource.transaction(async (manager) => {
        const member = await manager.save(
          manager.create(OrganizationMember, {
            userId: data.userId,
            organizationId,
          }),
        );

        await manager.save(
          manager.create(UserRole, {
            userId: data.userId,
            roleId: data.roleId,
            organizationId,
            memberId: member.id,
          }),
        );

        return member;
      });

      const { StripeService } = await import('./stripe.service.js');
      const stripeService = new StripeService();
      await stripeService.syncQuantity(organizationId);

      // Fix #6: Invalidate member count cache
      await UsageCacheService.invalidateMembers(organizationId);

      // Report seat usage to Stripe
      try {
        const memberRepo = AppDataSource.getRepository(OrganizationMember);
        const currentSeats = await memberRepo.count({
          where: { organizationId },
        });
        const { UsageBillingService } =
          await import('./usage-billing.service.js');
        await new UsageBillingService().reportSeatUsage(
          organizationId,
          currentSeats,
        );
      } catch (err) {
        this.logger.error(
          `Failed to report seat usage for org ${organizationId}:`,
          err,
        );
      }

      return member;
    }, 'OrganizationService.addMember');

  updateMemberRole = (
    memberId: string,
    roleId: string,
    requestingUserMembership?: any,
  ) =>
    this.safeExecute(async () => {
      const member = await this.orgRepo.findMemberById(memberId);
      if (!member) {
        throw new AppError('Member not found', 404);
      }

      const newRole = await AppDataSource.getRepository(Role).findOne({
        where: { id: roleId },
      });
      if (!newRole) throw new AppError('Role not found', 404);

      if (requestingUserMembership) {
        const ROLE_RANKS: Record<string, number> = {
          Owner: 100,
          Admin: 80,
          Manager: 60,
          Member: 40,
          Viewer: 20,
        };

        const getRank = (name: string) => ROLE_RANKS[name] || 0;
        const requesterRank = Math.max(
          ...(requestingUserMembership.roles || []).map(getRank),
        );

        if (requesterRank < 100) {
          const targetRank = Math.max(
            ...(member.roles || []).map((r: any) => getRank(r.role.name)),
          );
          const newRank = getRank(newRole.name);

          if (requesterRank <= targetRank) {
            throw new AppError(
              'Access denied. You cannot modify a member with equal or higher rank.',
              403,
            );
          }
          if (requesterRank < newRank) {
            throw new AppError(
              'Access denied. You cannot assign a role higher than your own.',
              403,
            );
          }
        }
      }

      return AppDataSource.transaction(async (manager) => {
        const isCurrentlyOwner = member.roles.some(
          (r) => r.role.name === 'Owner',
        );
        if (isCurrentlyOwner && newRole.name !== 'Owner') {
          const owners = await manager.count(UserRole, {
            where: {
              organizationId: member.organizationId,
              role: { name: 'Owner' },
            },
            relations: {
              role: true,
            } as any,
          });
          if (owners <= 1) {
            throw new AppError('Cannot demote the last owner.', 400);
          }
        }

        const userRole = await manager.findOne(UserRole, {
          where: {
            userId: member.userId,
            organizationId: member.organizationId,
          },
        });

        if (userRole) {
          userRole.roleId = roleId;
          userRole.memberId = member.id;
          await manager.save(userRole);
        } else {
          await manager.save(
            manager.create(UserRole, {
              userId: member.userId,
              roleId,
              organizationId: member.organizationId,
              memberId: member.id,
            }),
          );
        }

        return this.orgRepo.findMemberById(memberId);
      });
    }, 'OrganizationService.updateMemberRole');

  removeMember = (memberId: string) =>
    this.safeExecute(async () => {
      const member = await this.orgRepo.findMemberById(memberId);
      if (!member) {
        throw new AppError('Member not found', 404);
      }

      const isOwner = member.roles.some((r) => r.role.name === 'Owner');
      if (isOwner) {
        const owners = await AppDataSource.getRepository(UserRole).count({
          where: {
            organizationId: member.organizationId,
            role: { name: 'Owner' },
          },
          relations: {
            role: true,
          } as any,
        });
        if (owners <= 1) {
          throw new AppError(
            'Cannot remove the last owner. Transfer ownership first.',
            400,
          );
        }
      }

      await this.orgRepo.removeMember(memberId);
      this.logger.info(`Member removed: member=${memberId}`);

      const { StripeService } = await import('./stripe.service.js');
      const stripeService = new StripeService();
      await stripeService.syncQuantity(member.organizationId);

      // Fix #6: Invalidate member count cache
      await UsageCacheService.invalidateMembers(member.organizationId);

      // Report seat usage to Stripe
      try {
        const memberRepo = AppDataSource.getRepository(OrganizationMember);
        const currentSeats = await memberRepo.count({
          where: { organizationId: member.organizationId },
        });
        const { UsageBillingService } =
          await import('./usage-billing.service.js');
        await new UsageBillingService().reportSeatUsage(
          member.organizationId,
          currentSeats,
        );
      } catch (err) {
        this.logger.error(
          `Failed to report seat usage for org ${member.organizationId}:`,
          err,
        );
      }
    }, 'OrganizationService.removeMember');

  updateMemberStatus = (
    organizationId: string,
    memberId: string,
    status: 'ACTIVE' | 'SUSPENDED',
    actorUserId: string,
  ) =>
    this.safeExecute(async () => {
      const memberRepo = AppDataSource.getRepository(OrganizationMember);
      const member = await memberRepo.findOne({
        where: { id: memberId, organizationId },
        relations: { roles: { role: true } } as any,
      });

      if (!member) throw new AppError('Member not found', 404);

      // Prevent self-suspension
      if (member.userId === actorUserId) {
        throw new AppError('You cannot change your own member status', 400);
      }

      // Prevent suspending the last active Owner
      if (status === 'SUSPENDED') {
        const isOwner = member.roles?.some(
          (ur: any) => ur.role?.name === 'Owner',
        );
        if (isOwner) {
          const activeOwners = await memberRepo.count({
            where: { organizationId, status: 'ACTIVE' as any },
          });
          if (activeOwners <= 1) {
            throw new AppError('Cannot suspend the last active owner', 400);
          }
        }
      }

      await memberRepo.update({ id: memberId }, { status: status as any });
      this.logger.info(
        `Member status updated: member=${memberId} status=${status} by=${actorUserId}`,
      );
      return memberRepo.findOne({ where: { id: memberId } });
    }, 'OrganizationService.updateMemberStatus');

  transferOwnership = (
    organizationId: string,
    targetMemberId: string,
    currentUserId: string,
  ) =>
    this.safeExecute(async () => {
      const currentMember = await AppDataSource.getRepository(
        OrganizationMember,
      ).findOne({
        where: { organizationId, userId: currentUserId },
        relations: {
          roles: {
            role: true,
          },
        } as any,
      });
      if (!currentMember) {
        throw new AppError('Membership not found', 404);
      }
      const currentIsOwner = currentMember.roles.some(
        (r) => r.role.name === 'Owner',
      );
      if (!currentIsOwner) {
        throw new AppError(
          'Access denied. Only the Owner can transfer ownership.',
          403,
        );
      }

      const targetMember = await this.orgRepo.findMemberById(targetMemberId);
      if (!targetMember) {
        throw new AppError('Target member not found', 404);
      }
      if (targetMember.organizationId !== organizationId) {
        throw new AppError(
          'Target member belongs to another organization',
          400,
        );
      }

      const ownerRole = await AppDataSource.getRepository(Role).findOne({
        where: { organizationId, name: 'Owner' },
      });
      const adminRole = await AppDataSource.getRepository(Role).findOne({
        where: { organizationId, name: 'Admin' },
      });

      if (!ownerRole || !adminRole) {
        throw new AppError(
          'Required organization roles (Owner/Admin) are missing',
          500,
        );
      }

      await AppDataSource.transaction(async (manager) => {
        const currentUserRole = await manager.findOne(UserRole, {
          where: { userId: currentUserId, organizationId },
        });
        if (currentUserRole) {
          currentUserRole.roleId = adminRole.id;
          await manager.save(currentUserRole);
        }

        const targetUserRole = await manager.findOne(UserRole, {
          where: { userId: targetMember.userId, organizationId },
        });
        if (targetUserRole) {
          targetUserRole.roleId = ownerRole.id;
          await manager.save(targetUserRole);
        } else {
          await manager.save(
            manager.create(UserRole, {
              userId: targetMember.userId,
              roleId: ownerRole.id,
              organizationId,
              memberId: targetMember.id,
            }),
          );
        }
      });

      this.logger.info(
        `Ownership transferred: org=${organizationId} currentOwner=${currentUserId} newOwner=${targetMember.userId}`,
      );
    }, 'OrganizationService.transferOwnership');

  getOrganizationBySlug = (slug: string) =>
    this.safeExecute(async () => {
      const org = await this.orgRepo.findOrgBySlug(slug);
      if (!org) {
        throw new AppError('Organization not found', 404);
      }
      return org;
    }, 'OrganizationService.getOrganizationBySlug');
}
