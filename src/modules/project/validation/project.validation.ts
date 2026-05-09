import { z } from 'zod';
import {
  ProjectStatus,
  ProjectBillingType,
} from '../entities/project.entity.js';

const emptyStringToUndefined = z.preprocess(
  (val) => (val === '' || val === null ? undefined : val),
  z.string().optional(),
);

const emptyStringToDate = z.preprocess(
  (val) => (val === '' || val === null || val === undefined ? undefined : val),
  z.coerce.date().optional(),
);

export const createProjectSchema = z.object({
  name: z.string().min(1).max(255),
  description: emptyStringToUndefined,
  status: z.nativeEnum(ProjectStatus).optional(),
  billingType: z.nativeEnum(ProjectBillingType).optional(),
  budget: z.coerce.number().optional(),
  hourlyRate: z.coerce.number().optional(),
  isPrivate: z.boolean().optional(),
  allowPublicSharing: z.boolean().optional(),
  projectKey: z.preprocess(
    (val) =>
      typeof val !== 'string' || val === '' ? undefined : val.toUpperCase(),
    z.string().min(2).max(10).optional(),
  ),
  autoArchiveDays: z.coerce.number().min(0).max(365).optional(),
  startDate: emptyStringToDate,
  targetEndDate: emptyStringToDate,
  category: emptyStringToUndefined,
  clientId: z.preprocess(
    (val) => (val === '' || val === null ? undefined : val),
    z.string().uuid().optional(),
  ),
});

export const updateProjectSchema = z.object({
  name: z.string().min(1).max(255).optional(),
  description: emptyStringToUndefined,
  status: z.nativeEnum(ProjectStatus).optional(),
  billingType: z.nativeEnum(ProjectBillingType).optional(),
  budget: z.coerce.number().optional(),
  hourlyRate: z.coerce.number().optional(),
  isPrivate: z.boolean().optional(),
  allowPublicSharing: z.boolean().optional(),
  projectKey: z.preprocess(
    (val) =>
      typeof val !== 'string' || val === '' ? undefined : val.toUpperCase(),
    z.string().min(2).max(10).optional(),
  ),
  autoArchiveDays: z.coerce.number().min(0).max(365).optional(),
  startDate: emptyStringToDate,
  targetEndDate: emptyStringToDate,
  category: emptyStringToUndefined,
  clientId: z.preprocess(
    (val) => (val === '' || val === null ? undefined : val),
    z.string().uuid().optional(),
  ),
});
