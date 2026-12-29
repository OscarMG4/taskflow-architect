import type { TaskStatus } from './task.js';

export type TaskEventType = 'task.created' | 'task.status_changed' | 'task.deleted';

export interface TaskEvent {
  readonly id: string;
  readonly type: TaskEventType;
  readonly occurredAt: string;
  readonly task: {
    readonly id: string;
    readonly ownerId: string;
    readonly status: TaskStatus;
    readonly version: number;
    readonly createdAt: string;
    readonly completedAt: string | null;
  };
}
