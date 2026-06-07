import { NextFunction, Request, Response, Router } from 'express';
import { AppDataSource } from '../../config/data-source.js';
import { AppError } from '../../common/exceptions/app-error.js';
import { AuthMiddleware } from '../../common/middleware/auth.middleware.js';
import { SubscriptionMiddleware } from '../../common/middleware/subscription.middleware.js';
import { ProjectTemplateController } from './controllers/project-template.controller.js';
import { ProjectTemplateService } from './services/project-template.service.js';
import { ProjectTemplate } from './entities/project-template.entity.js';

const router = Router({ mergeParams: true });
const templateController = new ProjectTemplateController();
const templateService = new ProjectTemplateService();

// ── GET /organizations/:orgId/templates ──
// Lists org templates AND system templates (organizationId IS NULL)
router.get(
  '/:orgId/templates',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const repo = AppDataSource.getRepository(ProjectTemplate);
      const orgId = req.organizationId as string;
      const [orgTemplates, systemTemplates] = await Promise.all([
        repo.find({
          where: { organizationId: orgId },
          order: { createdAt: 'DESC' },
        }),
        repo
          .createQueryBuilder('t')
          .where('t.organization_id IS NULL')
          .orderBy('t.created_at', 'DESC')
          .getMany(),
      ]);
      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Templates retrieved successfully',
        data: { orgTemplates, systemTemplates },
      });
    } catch (err) {
      return next(err);
    }
  },
);

// ── POST /organizations/:orgId/templates ──
// Create a new template from scratch
router.post(
  '/:orgId/templates',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name, description, structureData } = req.body as {
        name: string;
        description?: string;
        structureData: ProjectTemplate['structureData'];
      };
      if (!name) {
        return next(new AppError('name is required', 400));
      }
      const result = await templateService.create(
        req.organizationId as string,
        { name, description, structureData: structureData ?? { tasks: [] } },
      );
      return res.status(201).json({
        success: true,
        statusCode: 201,
        message: 'Template created successfully',
        data: result,
      });
    } catch (err) {
      return next(err);
    }
  },
);

// ── GET /organizations/:orgId/templates/:templateId ──
router.get(
  '/:orgId/templates/:templateId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const templateId = req.params.templateId as string;
      const orgId = req.organizationId as string;
      const repo = AppDataSource.getRepository(ProjectTemplate);
      const template = await repo
        .createQueryBuilder('t')
        .where(
          't.id = :id AND (t.organization_id = :orgId OR t.organization_id IS NULL)',
          { id: templateId, orgId },
        )
        .getOne();
      if (!template) {
        return next(new AppError('Template not found', 404));
      }
      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Template retrieved successfully',
        data: template,
      });
    } catch (err) {
      return next(err);
    }
  },
);

// ── PATCH /organizations/:orgId/templates/:templateId ──
router.patch(
  '/:orgId/templates/:templateId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const templateId = req.params.templateId as string;
      const orgId = req.organizationId as string;
      const repo = AppDataSource.getRepository(ProjectTemplate);
      const template = await repo.findOne({
        where: { id: templateId, organizationId: orgId },
      });
      if (!template) {
        return next(new AppError('Template not found', 404));
      }

      const { name, description, structureData } = req.body as {
        name?: string;
        description?: string;
        structureData?: ProjectTemplate['structureData'];
      };

      if (name !== undefined) template.name = name;
      if (description !== undefined) template.description = description;
      if (structureData !== undefined) template.structureData = structureData;

      const updated = await repo.save(template);
      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Template updated successfully',
        data: updated,
      });
    } catch (err) {
      return next(err);
    }
  },
);

// ── DELETE /organizations/:orgId/templates/:templateId ──
router.delete(
  '/:orgId/templates/:templateId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const result = await templateService.delete(
        req.params.templateId as string,
        req.organizationId as string,
      );
      return res.status(200).json({
        success: true,
        statusCode: 200,
        message: 'Template deleted successfully',
        data: result,
      });
    } catch (err) {
      return next(err);
    }
  },
);

// ── POST /organizations/:orgId/projects/:projectId/save-as-template ──
// Snapshot an existing project's tasks into a new template
router.post(
  '/:orgId/projects/:projectId/save-as-template',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name, description } = req.body as {
        name: string;
        description?: string;
      };
      if (!name) {
        return next(new AppError('name is required', 400));
      }
      const result = await templateService.createFromProject(
        req.params.projectId as string,
        req.organizationId as string,
        name,
        description,
      );
      return res.status(201).json({
        success: true,
        statusCode: 201,
        message: 'Template created from project successfully',
        data: result,
      });
    } catch (err) {
      return next(err);
    }
  },
);

// ── POST /organizations/:orgId/templates/:templateId/create-project ──
// Create a new project pre-populated from a template
router.post(
  '/:orgId/templates/:templateId/create-project',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.checkProjectLimit,
  AuthMiddleware.authorize('projects:manage'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { name, projectKey, isPrivate, category, startDate } = req.body as {
        name: string;
        projectKey: string;
        isPrivate?: boolean;
        category?: string;
        startDate?: string;
      };
      if (!name) {
        return next(new AppError('name is required', 400));
      }
      if (!projectKey) {
        return next(new AppError('projectKey is required', 400));
      }
      const result = await templateService.deploy(
        req.organizationId as string,
        req.params.templateId as string,
        { name, projectKey, isPrivate, category },
        req.user!.id,
      );
      return res.status(201).json({
        success: true,
        statusCode: 201,
        message: 'Project created from template successfully',
        data: result,
      });
    } catch (err) {
      return next(err);
    }
  },
);

export const projectTemplateRouter = router;
export default router;
