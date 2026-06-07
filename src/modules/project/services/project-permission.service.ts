import { AppDataSource } from '../../../config/data-source.js';
import { ProjectPermissionOverride } from '../entities/project-permission-override.entity.js';
import { OrganizationMember } from '../../organization/entities/organization-member.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { BaseService } from '../../../common/base/base.service.js';
import { evaluatePermissions } from '../../../config/permissions.js';

export class ProjectPermissionService extends BaseService {
  private repo = AppDataSource.getRepository(ProjectPermissionOverride);
  private memberRepo = AppDataSource.getRepository(OrganizationMember);

  /** List all overrides for a project */
  async listByProject(projectId: string, organizationId: string) {
    return this.repo.find({
      where: { projectId, organizationId },
      relations: { member: { user: true } } as any,
    });
  }

  /** Upsert overrides for one member on one project */
  async upsert(
    projectId: string,
    memberId: string,
    organizationId: string,
    data: { grantedPermissions?: string[]; deniedPermissions?: string[] },
  ) {
    return this.safeExecute(async () => {
      // Validate member belongs to org
      const member = await this.memberRepo.findOne({
        where: { id: memberId, organizationId },
      });
      if (!member)
        throw new AppError('Member not found in this organization', 404);

      const existing = await this.repo.findOne({
        where: { projectId, memberId },
      });

      if (existing) {
        if (data.grantedPermissions !== undefined)
          existing.grantedPermissions = data.grantedPermissions;
        if (data.deniedPermissions !== undefined)
          existing.deniedPermissions = data.deniedPermissions;
        return this.repo.save(existing);
      }

      const override = this.repo.create({
        projectId,
        memberId,
        organizationId,
        grantedPermissions: data.grantedPermissions ?? [],
        deniedPermissions: data.deniedPermissions ?? [],
      });
      return this.repo.save(override);
    }, 'ProjectPermissionService.upsert');
  }

  /** Delete all overrides for a member on a project */
  async remove(projectId: string, memberId: string, organizationId: string) {
    return this.safeExecute(async () => {
      const override = await this.repo.findOne({
        where: { projectId, memberId, organizationId },
      });
      if (!override) throw new AppError('No override found', 404);
      await this.repo.remove(override);
      return { success: true };
    }, 'ProjectPermissionService.remove');
  }

  /**
   * Resolve the effective permission set for a member in the context of a project.
   * org_permissions ∪ granted  ∖  denied
   */
  async resolveEffective(
    memberId: string,
    projectId: string,
    orgPermissions: string[],
  ): Promise<string[]> {
    const override = await this.repo.findOne({
      where: { memberId, projectId },
    });

    if (!override) return orgPermissions;

    const granted = override.grantedPermissions ?? [];
    const denied = override.deniedPermissions ?? [];

    const effective = Array.from(
      new Set([...orgPermissions, ...granted]),
    ).filter((p) => !denied.includes(p));

    return effective;
  }

  /**
   * Check whether a member has a specific permission in the context of one project.
   * Used by route middleware when both org context and project context are available.
   */
  async hasProjectPermission(
    memberId: string,
    projectId: string,
    orgPermissions: string[],
    requiredPermission: string,
  ): Promise<boolean> {
    const effective = await this.resolveEffective(
      memberId,
      projectId,
      orgPermissions,
    );
    return evaluatePermissions(effective, requiredPermission);
  }
}
