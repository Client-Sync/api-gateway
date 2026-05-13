import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { SubscriptionMiddleware } from '../../../common/middleware/subscription.middleware.js';
import { upload } from '../../../common/middleware/upload.middleware.js';
import { validateFileType } from '../../../common/middleware/file-validation.middleware.js';
import { ValidateMiddleware } from '../../../common/middleware/validate.middleware.js';
import { CommentController } from '../controllers/comment.controller.js';
import { FileController } from '../controllers/file.controller.js';
import { ProjectController } from '../controllers/project.controller.js';
import { ProjectMemberController } from '../controllers/project-member.controller.js';
import { TaskController } from '../controllers/task.controller.js';
import { SearchController } from '../controllers/search.controller.js';

import {
  createProjectSchema,
  updateProjectSchema,
} from '../validation/project.validation.js';

import { MeetingController } from '../controllers/meeting.controller.js';
import { InvoiceController } from '../controllers/invoice.controller.js';
import {
  mutationRateLimiter,
  authRateLimiter,
} from '../../../common/middleware/rate-limiter.middleware.js';
import { StripeController } from '../../organization/controllers/stripe.controller.js';

const router = Router();
const controller = new ProjectController();
const memberController = new ProjectMemberController();
const fileController = new FileController();
const taskController = new TaskController();
const commentController = new CommentController();
const searchController = new SearchController();
const meetingController = new MeetingController();
const invoiceController = new InvoiceController();
const stripeController = new StripeController();

// FIX #10: Strict rate limiter for token generation (5 requests per minute per IP)
const tokenRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    statusCode: 429,
    message: 'Too many join requests, please slow down.',
    data: null,
  },
});

router.get(
  '/:orgId/projects',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  AuthMiddleware.authorize('projects:read'),
  controller.list,
);

router.get('/public/:slug/projects', controller.listPublic);

router.get('/public/:slug/projects/:id', controller.getPublicById);

router.post(
  '/public/:slug/projects/:projectId/invoices/:invoiceId/pay',
  mutationRateLimiter,
  stripeController.createClientInvoiceCheckout,
);

router.get(
  '/public/:slug/projects/:projectId/invoices',
  mutationRateLimiter,
  invoiceController.listPublic,
);

router.get(
  '/public/:slug/projects/:projectId/tasks',
  mutationRateLimiter,
  taskController.listPublic,
);

router.post(
  '/public/:slug/projects/:projectId/tasks/:id/approve',
  mutationRateLimiter,
  taskController.approvePublic,
);

router.get(
  '/public/:slug/projects/:projectId/files',
  mutationRateLimiter,
  fileController.listPublic,
);

router.get(
  '/public/:slug/projects/:projectId/comments',
  mutationRateLimiter,
  commentController.listPublic,
);

router.post(
  '/public/:slug/projects/:projectId/comments',
  mutationRateLimiter,
  commentController.createPublic,
);

router.post(
  '/:orgId/projects',
  AuthMiddleware.authenticate,
  mutationRateLimiter,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.checkProjectLimit,
  AuthMiddleware.authorize('projects:manage'),
  ValidateMiddleware.validate(createProjectSchema),
  controller.create,
);

router.get(
  '/:orgId/projects/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  AuthMiddleware.authorize('projects:read'),
  controller.getById,
);

router.patch(
  '/:orgId/projects/:id',
  AuthMiddleware.authenticate,
  mutationRateLimiter,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  AuthMiddleware.authorize('projects:manage'),
  ValidateMiddleware.validate(updateProjectSchema),
  controller.update,
);

router.delete(
  '/:orgId/projects/:id',
  AuthMiddleware.authenticate,
  mutationRateLimiter,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  controller.delete,
);

router.post(
  '/:orgId/projects/:id/archive',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.checkArchiveLimit,
  AuthMiddleware.authorize('projects:manage'),
  controller.archive,
);

router.post(
  '/:orgId/projects/:id/unarchive',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.checkRestoreLimit,
  AuthMiddleware.authorize('projects:manage'),
  controller.unarchive,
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
  validateFileType,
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

router.post(
  '/:orgId/projects/:projectId/comments/:commentId/decision',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  commentController.toggleDecision,
);

router.get(
  '/:orgId/search',
  AuthMiddleware.authenticate,
  authRateLimiter,
  AuthMiddleware.requireOrgFromParam,
  searchController.search,
);

router.get(
  '/:orgId/projects/:projectId/invoices',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  invoiceController.list,
);

router.post(
  '/:orgId/projects/:projectId/invoices',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  invoiceController.create,
);

router.get(
  '/:orgId/projects/:projectId/invoices/:invoiceId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  invoiceController.getById,
);

router.patch(
  '/:orgId/projects/:projectId/invoices/:invoiceId/status',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  invoiceController.updateStatus,
);

router.get(
  '/:orgId/projects/:projectId/members',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  memberController.list,
);

router.post(
  '/:orgId/projects/:projectId/members',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  memberController.add,
);

router.delete(
  '/:orgId/projects/:projectId/members/:userId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  memberController.remove,
);

router.delete(
  '/:orgId/projects/:projectId/leave',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  memberController.leave,
);

router.post(
  '/:orgId/projects/:projectId/meetings',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.authorize('projects:read'),
  meetingController.create,
);

router.get(
  '/:orgId/projects/:projectId/meetings',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.authorize('projects:read'),
  meetingController.list,
);

router.get(
  '/:orgId/projects/:projectId/meetings/:meetingId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.authorize('projects:read'),
  meetingController.getById,
);

router.patch(
  '/:orgId/projects/:projectId/meetings/:meetingId/notes',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.authorize('projects:read'),
  meetingController.updateNotes,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/token',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.authorize('projects:read'),
  tokenRateLimiter,
  meetingController.generateToken,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/end',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.authorize('projects:read'),
  meetingController.end,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/leave',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.authorize('projects:read'),
  meetingController.leave,
);

router.delete(
  '/:orgId/projects/:projectId/meetings/:meetingId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.authorize('projects:read'),
  meetingController.cancel,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/record',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.authorize('projects:read'),
  meetingController.startRecording,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/record/:egressId/stop',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.authorize('projects:read'),
  meetingController.stopRecording,
);

export default router;
