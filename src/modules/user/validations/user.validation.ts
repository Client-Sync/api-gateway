import { z } from 'zod';
import { PAGINATION } from '../../../config/constants.js';

export class UserValidation {
  static create = z.object({
    name: z
      .string()
      .min(2, 'Name must be at least 2 characters')
      .max(255, 'Name must be at most 255 characters')
      .trim(),
    email: z
      .string()
      .email('Invalid email address')
      .max(255, 'Email must be at most 255 characters')
      .trim()
      .toLowerCase(),
  });

  static update = z.object({
    name: z
      .string()
      .min(2, 'Name must be at least 2 characters')
      .max(255, 'Name must be at most 255 characters')
      .trim()
      .optional(),
    email: z
      .string()
      .email('Invalid email address')
      .max(255, 'Email must be at most 255 characters')
      .trim()
      .toLowerCase()
      .optional(),
  });

  static pagination = z.object({
    page: z.coerce.number().int().positive().default(PAGINATION.DEFAULT_PAGE),
    limit: z.coerce
      .number()
      .int()
      .positive()
      .max(PAGINATION.MAX_LIMIT)
      .default(PAGINATION.DEFAULT_LIMIT),
  });
}
