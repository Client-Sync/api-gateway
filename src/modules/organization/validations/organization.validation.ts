import { z } from 'zod';

export class OrganizationValidation {
  static create = z.object({
    name: z
      .string()
      .min(2, 'Name must be at least 2 characters')
      .max(255)
      .trim(),
    slug: z
      .string()
      .min(2)
      .max(100)
      .regex(
        /^[a-z0-9]+(?:-[a-z0-9]+)*$/,
        'Slug must be lowercase alphanumeric with hyphens',
      )
      .trim(),
    description: z.string().max(1000).optional(),
  });

  static update = z.object({
    name: z.string().min(2).max(255).trim().optional(),
    description: z.string().max(1000).nullable().optional(),
    logoUrl: z.string().url('Invalid logo URL').optional(),
    themeColor: z
      .string()
      .regex(/^#[0-9A-F]{6}$/i, 'Invalid hex color')
      .optional(),
  });

  static addMember = z.object({
    userId: z.string().uuid('Invalid user ID'),
    roleId: z.string().uuid('Invalid role ID'),
  });

  static updateMemberRole = z.object({
    roleId: z.string().uuid('Invalid role ID'),
  });
}
