import { z } from 'zod';

export const createWidgetSchema = z.object({
  widgetType: z.enum([
    'TASK_STATUS_CHART',
    'TASK_PRIORITY_CHART',
    'OVERDUE_TASKS',
    'RECENT_ACTIVITY',
    'TIME_TRACKING_SUMMARY',
    'MEMBER_WORKLOAD',
    'SPRINT_BURNDOWN',
    'PROJECT_PROGRESS',
    'UPCOMING_DEADLINES',
    'CUSTOM_METRIC',
  ]),
  title: z.string().min(1).max(255),
  gridX: z.number().int().nonnegative().optional(),
  gridY: z.number().int().nonnegative().optional(),
  gridW: z.number().int().positive().optional(),
  gridH: z.number().int().positive().optional(),
  config: z.record(z.string(), z.any()).optional(),
  isVisible: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

export const updateWidgetSchema = z.object({
  title: z.string().min(1).max(255).optional(),
  gridX: z.number().int().nonnegative().optional(),
  gridY: z.number().int().nonnegative().optional(),
  gridW: z.number().int().positive().optional(),
  gridH: z.number().int().positive().optional(),
  config: z.record(z.string(), z.any()).optional(),
  isVisible: z.boolean().optional(),
  sortOrder: z.number().int().optional(),
});

export const updateWidgetLayoutSchema = z.object({
  layouts: z.array(
    z.object({
      id: z.string().uuid(),
      gridX: z.number().int().nonnegative(),
      gridY: z.number().int().nonnegative(),
      gridW: z.number().int().positive(),
      gridH: z.number().int().positive(),
      sortOrder: z.number().int().optional(),
    }),
  ),
});
