import { Router, Request, Response, NextFunction } from 'express';
import rateLimit from 'express-rate-limit';
import { AuthMiddleware } from '../../../common/middleware/auth.middleware.js';
import { validateFileType } from '../../../common/middleware/file-validation.middleware.js';
import { SubscriptionMiddleware } from '../../../common/middleware/subscription.middleware.js';
import { upload } from '../../../common/middleware/upload.middleware.js';
import { ValidateMiddleware } from '../../../common/middleware/validate.middleware.js';
import { AutomationController } from '../controllers/automation.controller.js';
import { ChecklistController } from '../controllers/checklist.controller.js';
import { CommentController } from '../controllers/comment.controller.js';
import { CustomFieldController } from '../controllers/custom-field.controller.js';
import { DependencyController } from '../controllers/dependency.controller.js';
import { FileController } from '../controllers/file.controller.js';
import { LabelController } from '../controllers/label.controller.js';
import { ProjectMemberController } from '../controllers/project-member.controller.js';
import { ProjectTemplateController } from '../controllers/project-template.controller.js';
import { ProjectPermissionController } from '../controllers/project-permission.controller.js';
import { ProjectController } from '../controllers/project.controller.js';
import { SavedViewController } from '../controllers/saved-view.controller.js';
import { SearchController } from '../controllers/search.controller.js';
import { SprintController } from '../controllers/sprint.controller.js';
import { TaskHistoryController } from '../controllers/task-history.controller.js';
import { TaskController } from '../controllers/task.controller.js';
import { TimeEntryController } from '../controllers/time-entry.controller.js';
import { GanttController } from '../controllers/gantt.controller.js';
import { WorkflowStatusController } from '../controllers/workflow-status.controller.js';
import { DashboardWidgetController } from '../controllers/dashboard-widget.controller.js';
import { ProjectImportController } from '../controllers/project-import.controller.js';
import { Container } from '../../../common/services/container.js';
import { AppDataSource } from '../../../config/data-source.js';
import { MilestoneService } from '../services/milestone.service.js';
import { ProjectMemberService } from '../services/project-member.service.js';
import { TaskService } from '../services/task.service.js';
import { InvoiceService } from '../services/invoice.service.js';
// NOTE: Do NOT import Project/Task/Sprint entities here — circular dep via project-member.entity
// Use string-based AppDataSource.getRepository('...') instead (see health/velocity handlers below)

import {
  createProjectSchema,
  updateProjectSchema,
} from '../validation/project.validation.js';
import {
  createTaskSchema,
  updateTaskSchema,
} from '../validation/task.validation.js';
import { createInvoiceSchema } from '../validation/invoice.validation.js';
import {
  createWorkflowStatusSchema,
  updateWorkflowStatusSchema,
  reorderWorkflowStatusesSchema,
} from '../validation/workflow-status.validation.js';
import {
  createWidgetSchema,
  updateWidgetSchema,
  updateWidgetLayoutSchema,
} from '../validation/dashboard-widget.validation.js';

import {
  authRateLimiter,
  mutationRateLimiter,
} from '../../../common/middleware/rate-limiter.middleware.js';
import { StripeController } from '../../organization/controllers/stripe.controller.js';
import { InvoiceController } from '../controllers/invoice.controller.js';
import { MeetingController } from '../controllers/meeting.controller.js';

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
const projectPermissionController = new ProjectPermissionController();

const ganttController = Container.resolve(GanttController);
const workflowStatusController = Container.resolve(WorkflowStatusController);
const widgetController = Container.resolve(DashboardWidgetController);
const importController = Container.resolve(ProjectImportController);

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

const importRateLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    statusCode: 429,
    message: 'Too many import requests, please try again later.',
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
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.preventFrozen,
  SubscriptionMiddleware.enforceStoragePolicy,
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
  ValidateMiddleware.validate(createTaskSchema),
  taskController.create,
);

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
  ValidateMiddleware.validate(updateTaskSchema),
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

router.post(
  '/:orgId/projects/:projectId/tasks/:id/duplicate',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  taskController.duplicate,
);

router.delete(
  '/:orgId/projects/:projectId/tasks/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  taskController.delete,
);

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

router.get(
  '/:orgId/projects/:projectId/tasks/:taskId/history',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  taskHistoryController.list,
);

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
  AuthMiddleware.authorize('tasks:manage'),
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
  AuthMiddleware.authorize('tasks:manage'),
  commentController.createOnTask,
);

router.patch(
  '/:orgId/projects/:projectId/comments/:commentId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('tasks:manage'),
  commentController.update,
);

router.delete(
  '/:orgId/projects/:projectId/comments/:commentId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('tasks:manage'),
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
  ValidateMiddleware.validate(createInvoiceSchema),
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

router.get(
  '/:orgId/projects/:projectId/permissions',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrg,
  AuthMiddleware.authorize('projects:manage'),
  projectPermissionController.list,
);

router.put(
  '/:orgId/projects/:projectId/permissions/:memberId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrg,
  AuthMiddleware.authorize('projects:manage'),
  projectPermissionController.upsert,
);

router.delete(
  '/:orgId/projects/:projectId/permissions/:memberId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrg,
  AuthMiddleware.authorize('projects:manage'),
  projectPermissionController.remove,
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

router.get(
  '/:orgId/projects/:projectId/meetings/:meetingId/participants',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:read'),
  meetingController.getParticipants,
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

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/invite',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:update'),
  meetingController.invite,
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

router.get(
  '/:orgId/projects/:projectId/meetings/:meetingId/ical',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrg,
  AuthMiddleware.requireProjectAccess,
  meetingController.exportIcal,
);

router.patch(
  '/:orgId/projects/:projectId/meetings/:meetingId/action-items',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrg,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('meetings:update'),
  meetingController.updateActionItems,
);

router.post(
  '/:orgId/projects/:projectId/meetings/:meetingId/action-items/:itemId/convert',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrg,
  SubscriptionMiddleware.inject,
  SubscriptionMiddleware.requireFeature('meetings'),
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:create'),
  meetingController.convertActionItemToTask,
);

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

router.get(
  '/:orgId/projects/:projectId/gantt',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:read'),
  ganttController.getGanttData,
);

router.patch(
  '/:orgId/projects/:projectId/gantt/:taskId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  ganttController.updateTaskDates,
);

router.get(
  '/:orgId/projects/:projectId/gantt/critical-path',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:read'),
  ganttController.getCriticalPath,
);

router.get(
  '/:orgId/projects/:projectId/workflow-statuses',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:read'),
  workflowStatusController.list,
);

router.post(
  '/:orgId/projects/:projectId/workflow-statuses',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:manage'),
  ValidateMiddleware.validate(createWorkflowStatusSchema),
  workflowStatusController.create,
);

router.patch(
  '/:orgId/projects/:projectId/workflow-statuses/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:manage'),
  ValidateMiddleware.validate(updateWorkflowStatusSchema),
  workflowStatusController.update,
);

router.delete(
  '/:orgId/projects/:projectId/workflow-statuses/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:manage'),
  workflowStatusController.delete,
);

router.post(
  '/:orgId/projects/:projectId/workflow-statuses/reorder',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:manage'),
  ValidateMiddleware.validate(reorderWorkflowStatusesSchema),
  workflowStatusController.reorder,
);

router.get(
  '/:orgId/widgets',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  widgetController.list,
);

router.post(
  '/:orgId/widgets',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  ValidateMiddleware.validate(createWidgetSchema),
  widgetController.create,
);

router.patch(
  '/:orgId/widgets/layout',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  ValidateMiddleware.validate(updateWidgetLayoutSchema),
  widgetController.updateLayout,
);

router.patch(
  '/:orgId/widgets/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  ValidateMiddleware.validate(updateWidgetSchema),
  widgetController.update,
);

router.delete(
  '/:orgId/widgets/:id',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  widgetController.delete,
);

router.get(
  '/:orgId/projects/:projectId/invoices/:invoiceId/pdf',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('invoices:read'),
  invoiceController.previewPdf,
);

router.get(
  '/:orgId/projects/:projectId/invoices/:invoiceId/pdf/download',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('invoices:read'),
  invoiceController.downloadPdf,
);

router.post(
  '/:orgId/projects/import/jira',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  importRateLimiter,
  importController.importJira,
);

router.post(
  '/:orgId/projects/import/trello',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  importRateLimiter,
  importController.importTrello,
);

router.post(
  '/:orgId/projects/import/csv',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  importRateLimiter,
  importController.importCsv,
);

router.get(
  '/:orgId/search/global',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  searchController.globalSearch,
);

const milestoneService = new MilestoneService();

router.get(
  '/:orgId/projects/:projectId/milestones',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const projectId = String(req.params.projectId);
      const data = await milestoneService.list(projectId, orgId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:orgId/projects/:projectId/milestones',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:update'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const projectId = String(req.params.projectId);
      const data = await milestoneService.create({
        ...req.body,
        projectId,
        organizationId: orgId,
        createdBy: (req as any).user.id,
      });
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

router.patch(
  '/:orgId/projects/:projectId/milestones/:milestoneId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:update'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const milestoneId = String(req.params.milestoneId);
      const data = await milestoneService.update(milestoneId, orgId, req.body);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/:orgId/projects/:projectId/milestones/:milestoneId',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:update'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const milestoneId = String(req.params.milestoneId);
      const data = await milestoneService.delete(milestoneId, orgId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

const projectMemberService = new ProjectMemberService();

router.patch(
  '/:orgId/projects/:projectId/members/:memberId/role',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:update'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const projectId = String(req.params.projectId);
      const memberId = String(req.params.memberId);
      const data = await projectMemberService.updateMemberRole(
        projectId,
        memberId,
        orgId,
        req.body.role,
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:orgId/projects/:projectId/members/leave',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const projectId = String(req.params.projectId);
      const data = await projectMemberService.leaveProject(
        projectId,
        orgId,
        (req as any).user.id,
      );
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

const taskService = new TaskService();

router.post(
  '/:orgId/projects/:projectId/tasks/:taskId/watch',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const taskId = String(req.params.taskId);
      await taskService.watchTask(taskId, (req as any).user.id, orgId);
      res.json({ success: true, data: null });
    } catch (err) {
      next(err);
    }
  },
);

router.delete(
  '/:orgId/projects/:projectId/tasks/:taskId/watch',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const taskId = String(req.params.taskId);
      await taskService.unwatchTask(taskId, (req as any).user.id, orgId);
      res.json({ success: true, data: null });
    } catch (err) {
      next(err);
    }
  },
);

const invoiceService = new InvoiceService();

router.patch(
  '/:orgId/projects/:projectId/invoices/:invoiceId/void',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:update'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const invoiceId = String(req.params.invoiceId);
      const data = await invoiceService.voidInvoice(invoiceId, orgId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

router.post(
  '/:orgId/projects/:projectId/invoices/:invoiceId/send',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:update'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const invoiceId = String(req.params.invoiceId);
      const data = await invoiceService.sendInvoice(invoiceId, orgId);
      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:orgId/projects/:projectId/health',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const projectId = String(req.params.projectId);
      const projectRepo = AppDataSource.getRepository('projects') as any;
      const taskRepo = AppDataSource.getRepository('tasks') as any;

      const project = await projectRepo.findOne({
        where: { id: projectId, organizationId: orgId },
      });
      if (!project) {
        res.status(404).json({ success: false, message: 'Project not found' });
        return;
      }

      const tasks = await taskRepo.find({
        where: { projectId, organizationId: orgId, isArchived: false },
      });

      const doneTasks = tasks.filter((t: any) => t.status === 'DONE');
      const openTaskCount = tasks.filter(
        (t: any) => t.status !== 'DONE',
      ).length;
      const now = new Date();
      const overdueCount = tasks.filter(
        (t: any) =>
          t.dueDate && new Date(t.dueDate) < now && t.status !== 'DONE',
      ).length;
      const completionRate =
        tasks.length > 0 ? (doneTasks.length / tasks.length) * 100 : 0;

      const lastMs = project.updatedAt.getTime();
      const nowMs = Date.now();
      const hoursSinceUpdate = (nowMs - lastMs) / 3600000;

      const pulse =
        project.healthOverride ||
        (overdueCount > 3
          ? 'AT_RISK'
          : hoursSinceUpdate > 72
            ? 'STAGNANT'
            : 'HEALTHY');

      res.json({
        success: true,
        data: {
          pulse,
          lastActivity: project.updatedAt,
          openTaskCount,
          overdueCount,
          completionRate,
        },
      });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:orgId/projects/:projectId/automation-runs',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const projectId = String(req.params.projectId);
      const rows = await AppDataSource.query(
        `SELECT ar.*, a.name AS automation_name, a.trigger_type, a.action_type AS automation_action_type
         FROM automation_runs ar
         JOIN automations a ON a.id = ar.automation_id
         WHERE ar.organization_id = $1
           AND a.project_id = $2
         ORDER BY ar.created_at DESC
         LIMIT 50`,
        [orgId, projectId],
      );
      res.json({ success: true, data: rows });
    } catch (err) {
      next(err);
    }
  },
);

router.get(
  '/:orgId/projects/:projectId/sprints/velocity',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.authorize('projects:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const orgId = String(req.params.orgId);
      const projectId = String(req.params.projectId);
      const sprintRepo = AppDataSource.getRepository('sprints') as any;
      const sprints = await sprintRepo.find({
        where: {
          projectId,
          organizationId: orgId,
          status: 'COMPLETED',
        },
        order: { endDate: 'ASC' },
      });

      const data = sprints.map((s: any) => ({
        id: s.id,
        name: s.name,
        startDate: s.startDate,
        endDate: s.endDate,
        plannedPoints: s.plannedPoints,
        completedPoints: s.completedPoints,
      }));

      res.json({ success: true, data });
    } catch (err) {
      next(err);
    }
  },
);

// ── Active Timer (org-level) ───────────────────────────────────────────────
router.get(
  '/:orgId/active-timer',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  timeEntryController.getActiveTimer,
);

// ── Cycle Time Analytics ───────────────────────────────────────────────────
router.get(
  '/:orgId/projects/:projectId/cycle-time',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('projects:read'),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const { projectId, orgId } = req.params;
      const historyRepo = AppDataSource.getRepository('task_history') as any;

      // Find all status transitions to IN_PROGRESS and DONE per task
      const rows = await AppDataSource.query(
        `SELECT
           th.task_id,
           t.name AS task_name,
           t.task_key,
           MIN(CASE WHEN th.new_value = 'IN_PROGRESS' THEN th.created_at END) AS first_in_progress_at,
           MIN(CASE WHEN th.new_value = 'DONE'        THEN th.created_at END) AS first_done_at
         FROM task_history th
         JOIN tasks t ON t.id = th.task_id
         WHERE th.field = 'status'
           AND t.project_id = $1
           AND t.organization_id = $2
           AND th.new_value IN ('IN_PROGRESS', 'DONE')
         GROUP BY th.task_id, t.name, t.task_key
         HAVING
           MIN(CASE WHEN th.new_value = 'IN_PROGRESS' THEN th.created_at END) IS NOT NULL
           AND MIN(CASE WHEN th.new_value = 'DONE'    THEN th.created_at END) IS NOT NULL`,
        [projectId, orgId],
      );

      void historyRepo; // suppress unused warning

      const tasks = rows
        .map((r: any) => {
          const startMs = new Date(r.first_in_progress_at).getTime();
          const endMs = new Date(r.first_done_at).getTime();
          const cycleDays = parseFloat(
            ((endMs - startMs) / 86_400_000).toFixed(2),
          );
          return {
            taskId: r.task_id,
            taskKey: r.task_key,
            taskName: r.task_name,
            cycleDays,
          };
        })
        .filter((t: any) => t.cycleDays >= 0);

      const sorted = [...tasks].sort(
        (a: any, b: any) => a.cycleDays - b.cycleDays,
      );
      const avg = tasks.length
        ? parseFloat(
            (
              tasks.reduce((s: number, t: any) => s + t.cycleDays, 0) /
              tasks.length
            ).toFixed(2),
          )
        : 0;
      const median = sorted.length
        ? sorted[Math.floor(sorted.length / 2)].cycleDays
        : 0;
      const p95 = sorted.length
        ? sorted[Math.floor(sorted.length * 0.95)].cycleDays
        : 0;

      // Histogram buckets
      const buckets = [
        { label: '≤1d', min: 0, max: 1 },
        { label: '2–3d', min: 1, max: 3 },
        { label: '4–7d', min: 3, max: 7 },
        { label: '8–14d', min: 7, max: 14 },
        { label: '15–30d', min: 14, max: 30 },
        { label: '30d+', min: 30, max: Infinity },
      ].map((b) => ({
        label: b.label,
        count: tasks.filter(
          (t: any) => t.cycleDays > b.min && t.cycleDays <= b.max,
        ).length,
      }));

      res.json({
        success: true,
        data: { tasks, avg, median, p95, buckets, total: tasks.length },
      });
    } catch (err) {
      next(err);
    }
  },
);

// ── Task Recurrence ────────────────────────────────────────────────────────
router.get(
  '/:orgId/projects/:projectId/tasks/:id/recurrence',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:read'),
  taskController.getRecurrence,
);

router.post(
  '/:orgId/projects/:projectId/tasks/:id/recurrence',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  taskController.setRecurrence,
);

router.delete(
  '/:orgId/projects/:projectId/tasks/:id/recurrence',
  AuthMiddleware.authenticate,
  AuthMiddleware.requireOrgFromParam,
  AuthMiddleware.requireProjectAccess,
  AuthMiddleware.authorize('tasks:manage'),
  taskController.deleteRecurrence,
);

export default router;
