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
    logoUrl: z.string().url('Invalid logo URL').optional().or(z.literal('')),
    themeColor: z
      .string()
      .regex(/^#[0-9A-F]{6}$/i, 'Invalid hex color')
      .optional(),
    companyEmail: z
      .string()
      .email('Invalid email address')
      .optional()
      .or(z.literal('')),
    websiteUrl: z
      .string()
      .url('Invalid website URL')
      .optional()
      .or(z.literal('')),
    companyAddress: z.string().max(1000).optional().or(z.literal('')),
    taxId: z.string().max(100).optional().or(z.literal('')),
    timezone: z.string().min(1).max(50).optional(),
    currency: z.string().length(3).optional(),
  });

  static addMember = z.object({
    userId: z.string().uuid('Invalid user ID'),
    roleId: z.string().uuid('Invalid role ID'),
  });

  static updateMemberRole = z.object({
    roleId: z.string().uuid('Invalid role ID'),
  });
}
