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
        roles: string[]; // List of role names
        permissions: string[]; // Aggregated permission strings
      };
    }
  }
}
