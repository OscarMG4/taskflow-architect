export const TASK_STATUSES = ['pending', 'in_progress', 'completed'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface Task {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  createdAt: string;
  completedAt: string | null;
}

export interface TaskPage {
  items: Task[];
  total: number;
}

export interface TaskFilter {
  status: TaskStatus | '';
  limit: number;
  offset: number;
}

export interface NewTask {
  title: string;
  description: string;
}

export interface Credentials {
  email: string;
  password: string;
}

export const REPORT_FORMATS = ['json', 'csv'] as const;
export type ReportFormat = (typeof REPORT_FORMATS)[number];

export interface ReportRequest {
  id: string;
  format: ReportFormat;
}
