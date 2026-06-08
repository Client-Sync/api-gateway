import { ActivityLog } from './activity/entities/activity-log.entity.js';
import { Notification } from './activity/entities/notification.entity.js';
import { ApiKey } from './auth/entities/api-key.entity.js';
import { RefreshToken } from './auth/entities/refresh-token.entity.js';
import { Invitation } from './organization/entities/invitation.entity.js';
import { OrganizationMember } from './organization/entities/organization-member.entity.js';
import { Organization } from './organization/entities/organization.entity.js';
import { RolePermission } from './organization/entities/role-permission.entity.js';
import { Role } from './organization/entities/role.entity.js';
import { Subscription } from './organization/entities/subscription.entity.js';
import { StripeEvent } from './organization/entities/stripe-event.entity.js';
import { Plan } from './organization/entities/plan.entity.js';
import { UserRole } from './organization/entities/user-role.entity.js';
import { Team } from './organization/entities/team.entity.js';
import { Comment } from './project/entities/comment.entity.js';
import { Invoice } from './project/entities/invoice.entity.js';
import { Meeting } from './project/entities/meeting.entity.js';
import { ProjectFile } from './project/entities/project-file.entity.js';
import { ProjectMember } from './project/entities/project-member.entity.js';
import { Project } from './project/entities/project.entity.js';
import { Task } from './project/entities/task.entity.js';
import { TaskAssignee } from './project/entities/task-assignee.entity.js';
import { ChecklistItem } from './project/entities/checklist-item.entity.js';
import { SavedView } from './project/entities/saved-view.entity.js';
import { Label } from './project/entities/label.entity.js';
import { TaskLabel } from './project/entities/task-label.entity.js';
import { TimeEntry } from './project/entities/time-entry.entity.js';
import { TaskDependency } from './project/entities/task-dependency.entity.js';
import { TaskHistory } from './project/entities/task-history.entity.js';
import { Milestone } from './project/entities/milestone.entity.js';
import { Sprint } from './project/entities/sprint.entity.js';
import { CustomField } from './project/entities/custom-field.entity.js';
import { CustomFieldValue } from './project/entities/custom-field-value.entity.js';
import { Automation } from './project/entities/automation.entity.js';
import { ProjectTemplate } from './project/entities/project-template.entity.js';
import { TaskRecurrence } from './project/entities/task-recurrence.entity.js';
import { WorkflowStatus } from './project/entities/workflow-status.entity.js';
import { DashboardWidget } from './project/entities/dashboard-widget.entity.js';
import { SupportTicket } from './support/entities/support-ticket.entity.js';
import { User } from './user/entities/user.entity.js';
import { ProjectPermissionOverride } from './project/entities/project-permission-override.entity.js';
import { NotificationPreference } from './activity/entities/notification-preference.entity.js';
import { PushSubscription } from './activity/entities/push-subscription.entity.js';
import { AutomationRun } from './project/entities/automation-run.entity.js';
import { OrganizationPolicy } from './organization/entities/organization-policy.entity.js';
import { ScimToken } from './organization/entities/scim-token.entity.js';
import { InviteLink } from './organization/entities/invite-link.entity.js';
import { Webhook } from './organization/entities/webhook.entity.js';

export const entities = [
  ActivityLog,
  Notification,
  ApiKey,
  RefreshToken,
  Invitation,
  OrganizationMember,
  Organization,
  RolePermission,
  Role,
  Subscription,
  StripeEvent,
  Plan,
  UserRole,
  Team,
  Comment,
  Invoice,
  Meeting,
  ProjectFile,
  ProjectMember,
  Project,
  Task,
  TaskAssignee,
  ChecklistItem,
  SavedView,
  Label,
  TaskLabel,
  TimeEntry,
  TaskDependency,
  TaskHistory,
  Milestone,
  Sprint,
  CustomField,
  CustomFieldValue,
  Automation,
  ProjectTemplate,
  TaskRecurrence,
  WorkflowStatus,
  DashboardWidget,
  SupportTicket,
  User,
  ProjectPermissionOverride,
  NotificationPreference,
  AutomationRun,
  OrganizationPolicy,
  ScimToken,
  InviteLink,
  Webhook,
];
