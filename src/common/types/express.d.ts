export {};

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        email: string;
        name: string;
        isSuperAdmin: boolean;
      };
      organizationId?: string;
      membership?: {
        id: string;
        organizationId: string;
        userId: string;
        roles: string[];
        permissions: string[];
      };
      subscription?: {
        plan: string;
        status: string;
        currentPeriodEnd?: Date;
        isFrozen: boolean;
        isGracePeriod: boolean;
        storage?: {
          totalBytes: number;
          quotaBytes: number;
          policy: string;
          isOverLimit: boolean;
        };
        limits?: {
          maxActiveProjects: number;
          maxArchivedProjects: number;
          maxMembers: number;
          features: string[];
        };
      };

      projectMember?: {
        id: string;
        userId: string;
        projectId: string;
        role: string;
      };
    }
  }
}
