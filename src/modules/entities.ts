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
import { UserRole } from './organization/entities/user-role.entity.js';
import { Comment } from './project/entities/comment.entity.js';
import { Invoice } from './project/entities/invoice.entity.js';
import { Meeting } from './project/entities/meeting.entity.js';
import { ProjectFile } from './project/entities/project-file.entity.js';
import { ProjectMember } from './project/entities/project-member.entity.js';
import { Project } from './project/entities/project.entity.js';
import { Task } from './project/entities/task.entity.js';
import { SupportTicket } from './support/entities/support-ticket.entity.js';
import { User } from './user/entities/user.entity.js';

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
  UserRole,
  Comment,
  Invoice,
  Meeting,
  ProjectFile,
  ProjectMember,
  Project,
  Task,
  SupportTicket,
  User,
];
