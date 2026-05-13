import { BaseService } from '../../../common/base/base.service.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { OrganizationRepository } from '../repositories/organization.repository.js';
import { RoleService } from './role.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import { UserRole } from '../entities/user-role.entity.js';
import { Role } from '../entities/role.entity.js';
import { Organization } from '../entities/organization.entity.js';
import { OrganizationMember } from '../entities/organization-member.entity.js';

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
      const { BILLING_CONFIG } =
        await import('../../../config/billing.config.js');

      const sub = await AppDataSource.getRepository('subscriptions').findOne({
        where: { organizationId },
      });
      const plan =
        (sub as any)?.status === 'ACTIVE' || (sub as any)?.status === 'TRIALING'
          ? (sub as any).plan
          : 'FREE';
      const limit =
        BILLING_CONFIG.LIMITS[plan as keyof typeof BILLING_CONFIG.LIMITS]
          ?.MAX_MEMBERS || BILLING_CONFIG.LIMITS.FREE.MAX_MEMBERS;

      if (limit !== Infinity) {
        const currentCount = await AppDataSource.getRepository(
          'organization_members',
        ).count({
          where: { organizationId },
        });
        if (currentCount >= limit) {
          throw new AppError(
            `Member limit reached for ${plan} plan. Please upgrade to add more members.`,
            403,
          );
        }
      }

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
            relations: ['role'],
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
          relations: ['role'],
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
    }, 'OrganizationService.removeMember');

  getOrganizationBySlug = (slug: string) =>
    this.safeExecute(async () => {
      const org = await this.orgRepo.findOrgBySlug(slug);
      if (!org) {
        throw new AppError('Organization not found', 404);
      }
      return org;
    }, 'OrganizationService.getOrganizationBySlug');
}
