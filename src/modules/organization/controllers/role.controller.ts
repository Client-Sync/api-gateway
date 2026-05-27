import { Request, Response, NextFunction } from 'express';
import { RoleService } from '../services/role.service.js';
import { ActivityService } from '../../activity/services/activity.service.js';
import { AppDataSource } from '../../../config/data-source.js';
import { Role } from '../entities/role.entity.js';

export class RoleController {
  private roleService = new RoleService();
  private activityService = new ActivityService();

  list = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const roles = await this.roleService.list(req.organizationId!);
      res.status(200).json({ success: true, data: roles });
    } catch (err) {
      next(err);
    }
  };

  create = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = await this.roleService.create(req.organizationId!, req.body);

      const clientIp =
        (req.headers['x-forwarded-for'] as string) ||
        req.ip ||
        req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      await this.activityService.log({
        organizationId: req.organizationId!,
        userId: req.user?.id,
        action: 'ROLE_CREATED',
        resourceType: 'ROLE',
        resourceId: role.id,
        ipAddress: typeof clientIp === 'string' ? clientIp : undefined,
        userAgent,
        afterState: role,
        metadata: { name: role.name },
      });

      res.status(201).json({ success: true, data: role });
    } catch (err) {
      next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const roleRepo = AppDataSource.getRepository(Role);
      const beforeState = await roleRepo.findOne({
        where: { id: req.params.roleId, organizationId: req.organizationId! },
        relations: ['permissions'],
      });

      const role = await this.roleService.update(
        req.organizationId!,
        req.params.roleId,
        req.body,
      );

      const clientIp =
        (req.headers['x-forwarded-for'] as string) ||
        req.ip ||
        req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      await this.activityService.log({
        organizationId: req.organizationId!,
        userId: req.user?.id,
        action: 'ROLE_UPDATED',
        resourceType: 'ROLE',
        resourceId: role?.id,
        ipAddress: typeof clientIp === 'string' ? clientIp : undefined,
        userAgent,
        beforeState,
        afterState: role,
        metadata: { name: role?.name, updates: req.body },
      });

      res.status(200).json({ success: true, data: role });
    } catch (err) {
      next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const roleRepo = AppDataSource.getRepository(Role);
      const beforeState = await roleRepo.findOne({
        where: { id: req.params.roleId, organizationId: req.organizationId! },
        relations: ['permissions'],
      });

      await this.roleService.delete(
        req.organizationId!,
        req.params.roleId,
        req.body.fallbackRoleId,
      );

      const clientIp =
        (req.headers['x-forwarded-for'] as string) ||
        req.ip ||
        req.socket.remoteAddress;
      const userAgent = req.headers['user-agent'];

      await this.activityService.log({
        organizationId: req.organizationId!,
        userId: req.user?.id,
        action: 'ROLE_DELETED',
        resourceType: 'ROLE',
        resourceId: req.params.roleId,
        ipAddress: typeof clientIp === 'string' ? clientIp : undefined,
        userAgent,
        beforeState,
        metadata: {
          id: req.params.roleId,
          fallbackRoleId: req.body.fallbackRoleId,
          name: beforeState?.name,
        },
      });

      res.status(204).send();
    } catch (err) {
      next(err);
    }
  };
}
