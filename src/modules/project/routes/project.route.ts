import { Router } from 'express';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { upload } from '../../../common/middleware/upload.middleware.js';
import { ValidateMiddleware } from '../../../common/middleware/validate.middleware.js';
import { CommentController } from '../controllers/comment.controller.js';
import { FileController } from '../controllers/file.controller.js';
import { ProjectController } from '../controllers/project.controller.js';
import { TaskController } from '../controllers/task.controller.js';
import { SearchController } from '../controllers/search.controller.js';

import {
  createProjectSchema,
  updateProjectSchema,
} from '../validation/project.validation.js';

const router = Router();
const controller = new ProjectController();
const fileController = new FileController();
const taskController = new TaskController();
const commentController = new CommentController();
const searchController = new SearchController();

router.get(
  '/:orgId/projects',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  controller.list,
);

router.get('/public/:slug/projects', controller.listPublic);

router.get('/public/:slug/projects/:id', controller.getPublicById);

router.get(
  '/public/:slug/projects/:projectId/tasks',
  taskController.listPublic,
);

router.post(
  '/public/:slug/projects/:projectId/tasks/:id/approve',
  taskController.approvePublic,
);

router.get(
  '/public/:slug/projects/:projectId/files',
  fileController.listPublic,
);

router.get(
  '/public/:slug/projects/:projectId/comments',
  commentController.listPublic,
);

router.post(
  '/public/:slug/projects/:projectId/comments',
  commentController.createPublic,
);

router.post(
  '/:orgId/projects',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  ValidateMiddleware.validate(createProjectSchema),
  controller.create,
);

router.get(
  '/:orgId/projects/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  controller.getById,
);

router.patch(
  '/:orgId/projects/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  ValidateMiddleware.validate(updateProjectSchema),
  controller.update,
);

router.delete(
  '/:orgId/projects/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  controller.delete,
);

router.get(
  '/:orgId/projects/:projectId/files',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  fileController.list,
);

router.post(
  '/:orgId/projects/:projectId/files',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  upload.single('file'),
  fileController.upload,
);

router.delete(
  '/:orgId/projects/:projectId/files/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  fileController.delete,
);

router.get(
  '/:orgId/projects/:projectId/tasks',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  taskController.list,
);

router.post(
  '/:orgId/projects/:projectId/tasks',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  taskController.create,
);

router.patch(
  '/:orgId/projects/:projectId/tasks/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  taskController.update,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:id/approve',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  taskController.approve,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:id/reject',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  taskController.reject,
);

router.delete(
  '/:orgId/projects/:projectId/tasks/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  taskController.delete,
);

router.get(
  '/:orgId/projects/:projectId/comments',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  commentController.list,
);

router.post(
  '/:orgId/projects/:projectId/comments',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  commentController.create,
);

router.patch(
  '/:orgId/projects/:projectId/comments/:commentId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  commentController.update,
);

router.delete(
  '/:orgId/projects/:projectId/comments/:commentId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  commentController.delete,
);

router.post(
  '/:orgId/projects/:projectId/comments/:commentId/react',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  commentController.react,
);

router.post(
  '/:orgId/projects/:projectId/comments/:commentId/pin',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  commentController.togglePin,
);

router.get(
  '/:orgId/search',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  searchController.search,
);

export default router;
