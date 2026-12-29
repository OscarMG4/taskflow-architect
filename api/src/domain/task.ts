import { randomUUID } from 'node:crypto';
import type { TaskEvent, TaskEventType } from './task-event.js';

export const TASK_STATUSES = ['pending', 'in_progress', 'completed'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export interface TaskState {
  readonly id: string;
  readonly ownerId: string;
  readonly title: string;
  readonly description: string;
  readonly status: TaskStatus;
  readonly version: number;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly completedAt: Date | null;
}

export interface NewTask {
  readonly ownerId: string;
  readonly title: string;
  readonly description: string;
}

/**
 * Every change goes through this class, which records the matching event.
 * That makes it impossible to change a task and forget to announce it.
 */
export class Task {
  private readonly events: TaskEvent[] = [];

  private constructor(private state: TaskState) {}

  static create(input: NewTask, now: Date): Task {
    const task = new Task({
      ...input,
      id: randomUUID(),
      status: 'pending',
      version: 1,
      createdAt: now,
      updatedAt: now,
      completedAt: null,
    });
    task.record('task.created', now);
    return task;
  }

  static restore(state: TaskState): Task {
    return new Task(state);
  }

  changeStatus(status: TaskStatus, now: Date): void {
    if (status === this.state.status) return;

    this.state = {
      ...this.state,
      status,
      version: this.state.version + 1,
      updatedAt: now,
      completedAt: status === 'completed' ? now : null,
    };
    this.record('task.status_changed', now);
  }

  delete(now: Date): void {
    this.state = { ...this.state, version: this.state.version + 1, updatedAt: now };
    this.record('task.deleted', now);
  }

  snapshot(): TaskState {
    return this.state;
  }

  pendingEvents(): readonly TaskEvent[] {
    return this.events;
  }

  private record(type: TaskEventType, now: Date): void {
    const { id, ownerId, status, version, createdAt, completedAt } = this.state;
    this.events.push({
      id: randomUUID(),
      type,
      occurredAt: now.toISOString(),
      task: {
        id,
        ownerId,
        status,
        version,
        createdAt: createdAt.toISOString(),
        completedAt: completedAt?.toISOString() ?? null,
      },
    });
  }
}
