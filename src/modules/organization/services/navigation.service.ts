import { SubscriptionPlan } from '../entities/subscription.entity.js';

export interface NavItem {
  label: string;
  href: string;
  icon: string;
  requiredPermission?: string;
  requiredFeature?: string;
  requiredRole?: string;
}

export interface NavGroup {
  group: string;
  items: NavItem[];
}

export const MASTER_NAVIGATION: NavGroup[] = [
  {
    group: 'Workspace',
    items: [
      { label: 'Overview', href: '/dashboard', icon: 'LayoutDashboard' },
      {
        label: 'Organizations',
        href: '/dashboard/organizations',
        icon: 'Building2',
      },
      {
        label: 'Projects',
        href: '/dashboard/projects',
        icon: 'FolderKanban',
        requiredPermission: 'projects:read',
      },
      {
        label: 'Analytics',
        href: '/dashboard/analytics',
        icon: 'BarChart3',
        requiredPermission: 'projects:read',
      },
      {
        label: 'Templates',
        href: '/dashboard/templates',
        icon: 'LayoutTemplate',
        requiredPermission: 'projects:read',
      },
    ],
  },
  {
    group: 'Management',
    items: [
      {
        label: 'Team Members',
        href: '/dashboard/members',
        icon: 'Users',
        requiredPermission: 'members:read',
      },
      {
        label: 'Teams',
        href: '/dashboard/teams',
        icon: 'Users2',
        requiredPermission: 'members:read',
      },
      {
        label: 'Workload',
        href: '/dashboard/members/workload',
        icon: 'Activity',
        requiredPermission: 'members:read',
      },
      {
        label: 'Roles & Permissions',
        href: '/dashboard/roles',
        icon: 'ShieldCheck',
        requiredPermission: 'organizations:update',
      },
      {
        label: 'Billing',
        href: '/dashboard/billing',
        icon: 'CreditCard',
        requiredPermission: 'billing:read',
      },
    ],
  },
  {
    group: 'Admin',
    items: [
      {
        label: 'Settings',
        href: '/dashboard/settings',
        icon: 'Settings',
      },
      {
        label: 'Integrations',
        href: '/dashboard/settings/integrations',
        icon: 'Plug',
        requiredPermission: 'organizations:manage',
      },
      {
        label: 'Audit Log',
        href: '/dashboard/settings/audit-log',
        icon: 'Activity',
        requiredPermission: 'organizations:manage',
        requiredFeature: 'audit-logs',
      },
      {
        label: 'Support',
        href: '/dashboard/support',
        icon: 'LifeBuoy',
        requiredRole: 'Owner',
      },
    ],
  },
];

export class NavigationService {
  static getFilteredNavigation(
    permissions: string[],
    roles: string[],
    planFeatures: string[],
  ): NavGroup[] {
    const effectivePermissions = [...permissions];
    if (roles.includes('Owner') && !effectivePermissions.includes('*:*')) {
      effectivePermissions.push('*:*');
    }

    if (roles.includes('Admin') && effectivePermissions.length === 0) {
      effectivePermissions.push(
        'projects:manage',
        'projects:delete',
        'members:manage',
        'members:delete',
        'members:invite',
        'organizations:manage',
        'billing:read',
        'tasks:manage',
        'tasks:delete',
      );
    }

    if (roles.includes('Member') && effectivePermissions.length === 0) {
      effectivePermissions.push(
        'projects:read',
        'members:read',
        'organizations:read',
      );
    }

    return MASTER_NAVIGATION.map((group) => ({
      ...group,
      items: group.items.filter((item) => {
        if (item.requiredPermission) {
          const hasPerm =
            effectivePermissions.includes(item.requiredPermission) ||
            effectivePermissions.includes('*:*');
          if (!hasPerm) return false;
        }

        if (item.requiredRole) {
          if (!roles.includes(item.requiredRole)) return false;
        }

        if (item.requiredFeature) {
          if (!planFeatures.includes(item.requiredFeature)) return false;
        }

        return true;
      }),
    })).filter((group) => group.items.length > 0);
  }
}
