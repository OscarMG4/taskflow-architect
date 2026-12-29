import { z } from 'zod';
import { REPORT_FORMATS } from '../domain/report.js';
import { TASK_STATUSES } from '../domain/task.js';

const status = z.enum(TASK_STATUSES);

export const registerBody = z.object({
  email: z.string().trim().toLowerCase().pipe(z.email().max(254)),
  password: z.string().min(8).max(128),
});

export const loginBody = z.object({
  email: z.string().trim().toLowerCase(),
  password: z.string().max(128),
});

export const createTaskBody = z.object({
  title: z.string().trim().min(1).max(200),
  description: z.string().trim().max(2000).default(''),
});

export const changeStatusBody = z.object({ status });

export const taskParams = z.object({ id: z.uuid() });

export const requestReportBody = z.object({ format: z.enum(REPORT_FORMATS).default('json') });

export const reportParams = z.object({ id: z.uuid() });

export const listTasksQuery = z.object({
  status: status.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).max(1_000_000).default(0),
});
