import { Request, Response, NextFunction } from 'express';
import { RoleService } from '../services/role.service.js';

export class RoleController {
  private roleService = new RoleService();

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
      res.status(201).json({ success: true, data: role });
    } catch (err) {
      next(err);
    }
  };

  update = async (req: Request, res: Response, next: NextFunction) => {
    try {
      const role = await this.roleService.update(
        req.organizationId!,
        req.params.roleId,
        req.body,
      );
      res.status(200).json({ success: true, data: role });
    } catch (err) {
      next(err);
    }
  };

  delete = async (req: Request, res: Response, next: NextFunction) => {
    try {
      await this.roleService.delete(
        req.organizationId!,
        req.params.roleId,
        req.body.fallbackRoleId,
      );
      res.status(204).send();
    } catch (err) {
      next(err);
    }
  };
}
