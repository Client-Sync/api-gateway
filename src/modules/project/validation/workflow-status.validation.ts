import { z } from 'zod';

export const createWorkflowStatusSchema = z.object({
  name: z.string().min(1).max(50),
  category: z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED']),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
  sortOrder: z.number().int().optional(),
});

export const updateWorkflowStatusSchema = z.object({
  name: z.string().min(1).max(50).optional(),
  category: z.enum(['TODO', 'IN_PROGRESS', 'DONE', 'CANCELLED']).optional(),
  color: z
    .string()
    .regex(/^#[0-9A-Fa-f]{6}$/)
    .optional(),
  sortOrder: z.number().int().optional(),
});

export const reorderWorkflowStatusesSchema = z.object({
  statusIds: z.array(z.string().uuid()),
});
