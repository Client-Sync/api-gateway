import { z } from 'zod';
import { TaskType, TaskStatus, TaskPriority } from '../entities/task.entity.js';

const emptyStringToUndefined = z.preprocess(
  (val) => (val === '' || val === null ? undefined : val),
  z.string().optional(),
);

const emptyStringToDate = z.preprocess(
  (val) => (val === '' || val === null || val === undefined ? undefined : val),
  z.coerce.date().optional(),
);

export const createTaskSchema = z.object({
  name: z.string().min(1).max(255),
  description: emptyStringToUndefined,
  descriptionJson: z.record(z.string(), z.any()).optional(),
  taskType: z.nativeEnum(TaskType).optional(),
  parentTaskId: z.preprocess(
    (val) => (val === '' || val === null ? undefined : val),
    z.string().uuid().optional(),
  ),
  startDate: emptyStringToDate,
  dueDate: emptyStringToDate,
  storyPoints: z.coerce.number().int().optional(),
  sprintId: z.preprocess(
    (val) => (val === '' || val === null ? undefined : val),
    z.string().uuid().optional(),
  ),
  priority: z.nativeEnum(TaskPriority).optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  estimatedHours: z.coerce.number().min(0).optional(),
  price: z.coerce.number().min(0).optional(),
  assigneeId: z.preprocess(
    (val) => (val === '' || val === null ? undefined : val),
    z.string().uuid().optional(),
  ),
  assigneeIds: z.array(z.string().uuid()).optional(),
  watcherIds: z.array(z.string().uuid()).optional(),
});

export const updateTaskSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: emptyStringToUndefined,
  descriptionJson: z.record(z.string(), z.any()).optional(),
  taskType: z.nativeEnum(TaskType).optional(),
  parentTaskId: z.preprocess(
    (val) => (val === '' || val === null ? undefined : val),
    z.string().uuid().optional(),
  ),
  startDate: emptyStringToDate,
  dueDate: emptyStringToDate,
  storyPoints: z.coerce.number().int().optional(),
  sprintId: z.preprocess(
    (val) => (val === '' || val === null ? undefined : val),
    z.string().uuid().optional(),
  ),
  priority: z.nativeEnum(TaskPriority).optional(),
  status: z.nativeEnum(TaskStatus).optional(),
  estimatedHours: z.coerce.number().min(0).optional(),
  price: z.coerce.number().min(0).optional(),
  assigneeId: z.preprocess(
    (val) => (val === '' || val === null ? undefined : val),
    z.string().uuid().optional(),
  ),
  assigneeIds: z.array(z.string().uuid()).optional(),
  watcherIds: z.array(z.string().uuid()).optional(),
  isArchived: z.boolean().optional(),
});
