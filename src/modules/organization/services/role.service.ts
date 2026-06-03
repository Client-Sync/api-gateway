import { AppDataSource } from '../../../config/data-source.js';
import { Role } from '../entities/role.entity.js';
import { RolePermission } from '../entities/role-permission.entity.js';
import { UserRole } from '../entities/user-role.entity.js';
import { AppError } from '../../../common/exceptions/app-error.js';
import { IsNull } from 'typeorm';

export class RoleService {
  private roleRepo = AppDataSource.getRepository(Role);
  private permRepo = AppDataSource.getRepository(RolePermission);
  private userRoleRepo = AppDataSource.getRepository(UserRole);

  async list(orgId: string) {
    const roles = await this.roleRepo.find({
      where: [
        { organizationId: orgId },
        { isSystem: true, organizationId: IsNull() },
      ],
      relations: {
        permissions: true
      } as any,
    });

    const seen = new Set<string>();
    const result: Role[] = [];

    // Prioritize organization-specific roles
    for (const role of roles) {
      if (role.organizationId === orgId) {
        seen.add(role.name.toLowerCase());
        result.push(role);
      }
    }

    // Include global system roles only if not overridden by name
    for (const role of roles) {
      if (!role.organizationId) {
        if (!seen.has(role.name.toLowerCase())) {
          seen.add(role.name.toLowerCase());
          result.push(role);
        }
      }
    }

    return result;
  }

  async create(
    orgId: string,
    data: {
      name: string;
      description?: string;
      permissions: string[];
      isSystem?: boolean;
    },
    manager?: any,
  ) {
    const exec = manager || AppDataSource.manager;

    const role = exec.create(Role, {
      name: data.name,
      description: data.description,
      organizationId: orgId,
      isSystem: data.isSystem || false,
    });

    const savedRole = await exec.save(role);

    const perms = data.permissions.map((p: string) =>
      exec.create(RolePermission, {
        roleId: savedRole.id,
        permission: p,
      }),
    );

    await exec.save(perms);

    return savedRole;
  }

  async update(
    orgId: string,
    roleId: string,
    data: { name?: string; description?: string; permissions?: string[] },
  ) {
    const role = await this.roleRepo.findOne({
      where: { id: roleId, organizationId: orgId },
    });

    if (!role) throw new AppError('Role not found', 404);
    if (role.isSystem)
      throw new AppError('System roles cannot be modified', 403);

    return AppDataSource.transaction(async (manager) => {
      if (data.name) role.name = data.name;
      if (data.description) role.description = data.description;

      role.version += 1;
      await manager.save(role);

      if (data.permissions) {
        await manager.delete(RolePermission, { roleId });
        const perms = data.permissions.map((p: string) =>
          manager.create(RolePermission, {
            roleId,
            permission: p,
          }),
        );
        await manager.save(perms);
      }

      return this.roleRepo.findOne({
        where: { id: roleId },
        relations: {
        permissions: true
      } as any,
      });
    });
  }

  async delete(orgId: string, roleId: string, fallbackRoleId?: string) {
    const role = await this.roleRepo.findOne({
      where: { id: roleId, organizationId: orgId },
    });

    if (!role) throw new AppError('Role not found', 404);
    if (role.isSystem)
      throw new AppError('System roles cannot be deleted', 403);

    return AppDataSource.transaction(async (manager) => {
      const usersWithRole = await manager.find(UserRole, { where: { roleId } });

      if (usersWithRole.length > 0) {
        if (!fallbackRoleId) {
          const defaultRole = await manager.findOne(Role, {
            where: { name: 'Member', isSystem: true },
          });
          if (!defaultRole)
            throw new AppError('Default role not found for reassignment', 500);
          fallbackRoleId = defaultRole.id;
        }

        for (const userRole of usersWithRole) {
          userRole.roleId = fallbackRoleId;
        }
        await manager.save(usersWithRole);
      }

      await manager.delete(Role, { id: roleId });
    });
  }

  async seedDefaultRoles(orgId: string, manager?: any) {
    const defaults = [
      { name: 'Owner', permissions: ['*:*'] },
      {
        name: 'Admin',
        permissions: [
          'projects:*',
          'members:*',
          'organizations:read',
          'organizations:update',
          'tasks:*',
          'meetings:*',
          'invoices:*',
        ],
      },
      {
        name: 'Manager',
        permissions: [
          'projects:read',
          'projects:create',
          'projects:update',
          'tasks:manage',
          'meetings:manage',
          'meetings:read',
          'invoices:read',
        ],
      },
      {
        name: 'Member',
        permissions: ['projects:read', 'tasks:manage', 'meetings:read'],
      },
      {
        name: 'Viewer',
        permissions: ['projects:read', 'tasks:read', 'meetings:read'],
      },
    ];

    for (const def of defaults) {
      await this.create(
        orgId,
        {
          name: def.name,
          description: `Default ${def.name} role`,
          permissions: def.permissions,
          isSystem: true,
        },
        manager,
      );
    }
  }
}
