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
import { LabelController } from '../controllers/label.controller.js';
import { TimeEntryController } from '../controllers/time-entry.controller.js';
import { DependencyController } from '../controllers/dependency.controller.js';
import { TaskHistoryController } from '../controllers/task-history.controller.js';
import { SprintController } from '../controllers/sprint.controller.js';
import { CustomFieldController } from '../controllers/custom-field.controller.js';
import { AutomationController } from '../controllers/automation.controller.js';
import { ChecklistController } from '../controllers/checklist.controller.js';
import { SavedViewController } from '../controllers/saved-view.controller.js';
import { ProjectTemplateController } from '../controllers/project-template.controller.js';
import { ProjectAuthMiddleware } from '../../../common/middleware/project-auth.middleware.js';
import { ProjectRole } from '../entities/project-member.entity.js';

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
const labelController = new LabelController();
const timeEntryController = new TimeEntryController();
const dependencyController = new DependencyController();
const taskHistoryController = new TaskHistoryController();
const stripeController = new StripeController();
const sprintController = new SprintController();
const customFieldController = new CustomFieldController();
const automationController = new AutomationController();
const checklistController = new ChecklistController();
const savedViewController = new SavedViewController();
const templateController = new ProjectTemplateController();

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
  AuthMiddleware.requireProjectAccess,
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
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:manage'),
  ValidateMiddleware.validate(updateProjectSchema),
  controller.update,
);

router.delete(
  '/:orgId/projects/:id',
  AuthMiddleware.authenticate,
  mutationRateLimiter,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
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
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:read'),
  fileController.list,
);

router.post(
  '/:orgId/projects/:projectId/files',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:manage'),
  upload.single('file'),
  validateFileType,
  fileController.upload,
);

router.delete(
  '/:orgId/projects/:projectId/files/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:manage'),
  fileController.delete,
);

router.get(
  '/:orgId/projects/:projectId/tasks',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:read'),
  taskController.list,
);

router.get(
  '/:orgId/projects/:projectId/tasks/export',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:read'),
  taskController.exportCsv,
);

router.get(
  '/:orgId/projects/:projectId/tasks/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:read'),
  taskController.getById,
);

router.post(
  '/:orgId/projects/:projectId/tasks',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  taskController.create,
);

// Bulk update MUST come before /:id routes
router.patch(
  '/:orgId/projects/:projectId/tasks/bulk',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  taskController.bulkUpdate,
);

router.patch(
  '/:orgId/projects/:projectId/tasks/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  taskController.update,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:id/approve',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  taskController.approve,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:id/reject',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  taskController.reject,
);

router.delete(
  '/:orgId/projects/:projectId/tasks/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  taskController.delete,
);

// ── Labels ──
router.get(
  '/:orgId/projects/:projectId/labels',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  labelController.list,
);

router.post(
  '/:orgId/projects/:projectId/labels',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  labelController.create,
);

router.patch(
  '/:orgId/projects/:projectId/labels/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  labelController.update,
);

router.delete(
  '/:orgId/projects/:projectId/labels/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  labelController.delete,
);

router.get(
  '/:orgId/projects/:projectId/tasks/:taskId/labels',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  labelController.listByTask,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:taskId/labels',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  labelController.addToTask,
);

router.delete(
  '/:orgId/projects/:projectId/tasks/:taskId/labels/:labelId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  labelController.removeFromTask,
);

// ── Time Entries ──
router.get(
  '/:orgId/projects/:projectId/tasks/:taskId/time-entries',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  timeEntryController.list,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:taskId/time-entries',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  timeEntryController.create,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:taskId/time-entries/start',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  timeEntryController.startTimer,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:taskId/time-entries/stop',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  timeEntryController.stopTimer,
);

router.delete(
  '/:orgId/projects/:projectId/tasks/:taskId/time-entries/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  timeEntryController.delete,
);

// ── Task Dependencies ──
router.get(
  '/:orgId/projects/:projectId/tasks/:taskId/dependencies',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  dependencyController.list,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:taskId/dependencies',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  dependencyController.create,
);

router.delete(
  '/:orgId/projects/:projectId/tasks/:taskId/dependencies/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  dependencyController.delete,
);

// ── Task History ──
router.get(
  '/:orgId/projects/:projectId/tasks/:taskId/history',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  taskHistoryController.list,
);

// ── Task Checklists ──
router.get(
  '/:orgId/projects/:projectId/tasks/:taskId/checklists',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  checklistController.list,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:taskId/checklists',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  checklistController.create,
);

router.patch(
  '/:orgId/projects/:projectId/tasks/:taskId/checklists/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  checklistController.update,
);

router.delete(
  '/:orgId/projects/:projectId/tasks/:taskId/checklists/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  checklistController.delete,
);

// ── Project Saved Views ──
router.get(
  '/:orgId/projects/:projectId/saved-views',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  savedViewController.list,
);

router.post(
  '/:orgId/projects/:projectId/saved-views',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  savedViewController.create,
);

router.delete(
  '/:orgId/projects/:projectId/saved-views/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  savedViewController.delete,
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

router.get(
  '/:orgId/projects/:projectId/tasks/:taskId/comments',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  commentController.listByTask,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:taskId/comments',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  commentController.createOnTask,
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
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('invoices:read'),
  invoiceController.list,
);

router.post(
  '/:orgId/projects/:projectId/invoices',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('invoices:manage'),
  invoiceController.create,
);

router.get(
  '/:orgId/projects/:projectId/invoices/:invoiceId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('invoices:read'),
  invoiceController.getById,
);

router.patch(
  '/:orgId/projects/:projectId/invoices/:invoiceId/status',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('invoices:manage'),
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
  '/:orgId/projects/:projectId/star',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  memberController.toggleStar,
);

router.post(
  '/:orgId/projects/:projectId/meetings',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:create'),
  meetingController.create,
);

router.get(
  '/:orgId/projects/:projectId/meetings',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:read'),
  meetingController.list,
);

router.get(
  '/:orgId/projects/:projectId/meetings/:meetingId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:read'),
  meetingController.getById,
);

router.patch(
  '/:orgId/projects/:projectId/meetings/:meetingId/notes',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:update'),
  meetingController.updateNotes,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/token',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:read'),
  tokenRateLimiter,
  meetingController.generateToken,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/end',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:update'),
  meetingController.end,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/leave',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:read'),
  meetingController.leave,
);

router.delete(
  '/:orgId/projects/:projectId/meetings/:meetingId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:delete'),
  meetingController.cancel,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/record',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:update'),
  meetingController.startRecording,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/record/:egressId/stop',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:update'),
  meetingController.stopRecording,
);

// ── Sprints ──
router.get(
  '/:orgId/projects/:projectId/sprints',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  sprintController.list,
);

router.post(
  '/:orgId/projects/:projectId/sprints',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  sprintController.create,
);

router.patch(
  '/:orgId/projects/:projectId/sprints/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  sprintController.update,
);

router.delete(
  '/:orgId/projects/:projectId/sprints/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  sprintController.delete,
);

router.post(
  '/:orgId/projects/:projectId/sprints/:id/complete',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  sprintController.complete,
);

router.get(
  '/:orgId/projects/:projectId/sprints/:id/burndown',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  sprintController.getBurndown,
);

// ── Custom Fields ──
router.get(
  '/:orgId/projects/:projectId/custom-fields',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('custom-fields'),
  AuthMiddleware.authorize('projects:read'),
  customFieldController.list,
);

router.post(
  '/:orgId/projects/:projectId/custom-fields',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('custom-fields'),
  AuthMiddleware.authorize('projects:manage'),
  customFieldController.create,
);

router.patch(
  '/:orgId/projects/:projectId/custom-fields/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('custom-fields'),
  AuthMiddleware.authorize('projects:manage'),
  customFieldController.update,
);

router.delete(
  '/:orgId/projects/:projectId/custom-fields/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('custom-fields'),
  AuthMiddleware.authorize('projects:manage'),
  customFieldController.delete,
);

router.get(
  '/:orgId/projects/:projectId/tasks/:taskId/custom-values',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('custom-fields'),
  AuthMiddleware.authorize('projects:read'),
  customFieldController.listValues,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:taskId/custom-values',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('custom-fields'),
  AuthMiddleware.authorize('projects:manage'),
  customFieldController.updateValues,
);

// ── Automations ──
router.get(
  '/:orgId/projects/:projectId/automations',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('automations'),
  AuthMiddleware.authorize('projects:read'),
  automationController.list,
);

router.post(
  '/:orgId/projects/:projectId/automations',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('automations'),
  AuthMiddleware.authorize('projects:manage'),
  automationController.create,
);

router.patch(
  '/:orgId/projects/:projectId/automations/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('automations'),
  AuthMiddleware.authorize('projects:manage'),
  automationController.update,
);

router.delete(
  '/:orgId/projects/:projectId/automations/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.requireFeature('automations'),
  AuthMiddleware.authorize('projects:manage'),
  automationController.delete,
);

// ── Project Templates ──
router.get(
  '/:orgId/projects/templates',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  templateController.list,
);

router.post(
  '/:orgId/projects/templates',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  templateController.create,
);

router.post(
  '/:orgId/projects/templates/from-project',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  templateController.createFromProject,
);

router.post(
  '/:orgId/projects/templates/deploy',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  templateController.deploy,
);

router.get(
  '/:orgId/projects/templates/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  templateController.getById,
);

router.delete(
  '/:orgId/projects/templates/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:manage'),
  templateController.delete,
);

export default router;
