import { AppDataSource } from '../../config/data-source.js';
import { BaseService } from '../../common/base/base.service.js';
import { AppError } from '../../common/exceptions/app-error.js';
import { Organization } from './entities/organization.entity.js';
import { OrganizationMember } from './entities/organization-member.entity.js';
import { Role } from './entities/role.entity.js';
import { Team } from './entities/team.entity.js';

export interface OrgExportData {
  exportedAt: string;
  organization: Record<string, unknown>;
  members: Record<string, unknown>[];
  roles: Record<string, unknown>[];
  teams: Record<string, unknown>[];
  projects: Array<
    Record<string, unknown> & { tasks: Record<string, unknown>[] }
  >;
}

export class OrgExportService extends BaseService {
  exportOrgData = (orgId: string): Promise<OrgExportData> =>
    this.safeExecute(async () => {
      const orgRepo = AppDataSource.getRepository(Organization);
      const memberRepo = AppDataSource.getRepository(OrganizationMember);
      const roleRepo = AppDataSource.getRepository(Role);
      const teamRepo = AppDataSource.getRepository(Team);

      // Organization
      const organization = await orgRepo.findOne({
        where: { id: orgId },
        relations: { subscription: true } as any,
      });

      if (!organization) {
        throw new AppError('Organization not found', 404);
      }

      // Members with user info and their assigned roles
      const members = await memberRepo.find({
        where: { organizationId: orgId },
        relations: { user: true, roles: { role: true } } as any,
        order: { createdAt: 'ASC' },
      });

      // Roles with their permissions
      const roles = await roleRepo.find({
        where: { organizationId: orgId },
        relations: { permissions: true },
        order: { createdAt: 'ASC' },
      });

      // Teams with their members
      const teams = await teamRepo.find({
        where: { organizationId: orgId },
        relations: { members: true } as any,
        order: { createdAt: 'ASC' },
      });

      // Projects — dynamically import to avoid hard coupling to the project module
      let projects: Array<
        Record<string, unknown> & { tasks: Record<string, unknown>[] }
      > = [];
      try {
        const { Project } =
          await import('../project/entities/project.entity.js');
        const { Task } = await import('../project/entities/task.entity.js');

        const projectRepo = AppDataSource.getRepository(Project);
        const taskRepo = AppDataSource.getRepository(Task);

        const rawProjects = await projectRepo.find({
          where: { organizationId: orgId },
          order: { createdAt: 'ASC' },
        });

        projects = await Promise.all(
          rawProjects.map(async (project) => {
            const tasks = await taskRepo.find({
              where: { projectId: project.id },
              order: { createdAt: 'ASC' },
            });
            return { ...project, tasks } as unknown as Record<
              string,
              unknown
            > & {
              tasks: Record<string, unknown>[];
            };
          }),
        );
      } catch (err) {
        this.logger.error(
          'OrgExportService: failed to load project/task data:',
          err,
        );
        // Non-fatal — export still returns org/member/role/team data
      }

      // Scrub sensitive columns from members before returning
      const sanitizedMembers = members.map((m) => {
        const { user, ...rest } = m as any;
        const { passwordHash, twoFactorSecret, ...safeUser } = user ?? {};
        return { ...rest, user: safeUser };
      });

      return {
        exportedAt: new Date().toISOString(),
        organization: organization as unknown as Record<string, unknown>,
        members: sanitizedMembers,
        roles: roles as unknown as Record<string, unknown>[],
        teams: teams as unknown as Record<string, unknown>[],
        projects,
      };
    }, 'OrgExportService.exportOrgData') as unknown as Promise<OrgExportData>;
}
