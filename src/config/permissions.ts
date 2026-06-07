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

// Actions that "manage" covers. It means "configure the resource type" —
// NOT delete. Wildcard (*) is the only way to grant delete implicitly.
const MANAGE_COVERS: Action[] = [Action.CREATE, Action.READ, Action.UPDATE];

export function evaluatePermissions(
  userPermissions: string[],
  requiredPermission: string,
): boolean {
  // Super-admin wildcard
  if (userPermissions.includes('*:*') || userPermissions.includes('*'))
    return true;

  // Exact match
  if (userPermissions.includes(requiredPermission)) return true;

  const [reqResource, reqAction] = requiredPermission.split(':') as [
    Resource,
    Action,
  ];

  // resource:* grants everything for that resource
  if (userPermissions.includes(`${reqResource}:*`)) return true;

  // resource:manage grants create/read/update only — NOT delete
  if (
    userPermissions.includes(`${reqResource}:${Action.MANAGE}`) &&
    MANAGE_COVERS.includes(reqAction as Action)
  ) {
    return true;
  }

  return false;
}
