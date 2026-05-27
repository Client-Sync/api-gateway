export enum Resource {
  USERS = 'users',
  ORGANIZATIONS = 'organizations',
  MEMBERS = 'members',
  PROJECTS = 'projects',
  TASKS = 'tasks',
  FILES = 'files',
  BILLING = 'billing',
  MEETINGS = 'meetings',
  INVOICES = 'invoices',
}

export enum Action {
  CREATE = 'create',
  READ = 'read',
  UPDATE = 'update',
  DELETE = 'delete',
  MANAGE = 'manage',
}

export type Permission = `${Resource}:${Action}` | `${Resource}:*` | '*:*';

export interface PermissionGroup {
  name: string;
  permissions: Permission[];
}

export const PERMISSION_GROUPS: PermissionGroup[] = [
  {
    name: 'Project Management',
    permissions: [
      'projects:*',
      'projects:read',
      'projects:create',
      'projects:update',
      'projects:delete',
    ],
  },
  {
    name: 'Task Operations',
    permissions: [
      'tasks:*',
      'tasks:read',
      'tasks:create',
      'tasks:update',
      'tasks:delete',
    ],
  },
  {
    name: 'Team & Organization',
    permissions: [
      'members:*',
      'members:read',
      'members:create',
      'members:update',
      'organizations:read',
      'organizations:update',
    ],
  },
  {
    name: 'Financials',
    permissions: [
      'billing:*',
      'billing:read',
      'billing:manage',
      'invoices:*',
      'invoices:read',
      'invoices:manage',
    ],
  },
  {
    name: 'Meetings',
    permissions: [
      'meetings:*',
      'meetings:read',
      'meetings:create',
      'meetings:update',
      'meetings:delete',
    ],
  },
];

export function evaluatePermissions(
  userPermissions: string[],
  requiredPermission: string,
): boolean {
  if (userPermissions.includes('*:*') || userPermissions.includes('*'))
    return true;
  if (userPermissions.includes(requiredPermission)) return true;

  const [reqResource, reqAction] = requiredPermission.split(':');

  if (
    userPermissions.includes(`${reqResource}:*`) ||
    userPermissions.includes(`${reqResource}:manage`)
  ) {
    return true;
  }

  return false;
}
