import type {
  ReportRepository,
  TaskPage,
  TaskQuery,
  TaskRepository,
  UserRepository,
} from '../../src/application/ports.js';
import { EmailAlreadyRegisteredError } from '../../src/domain/errors.js';
import type { Report, ReportRequestedEvent } from '../../src/domain/report.js';
import { Task, type TaskState } from '../../src/domain/task.js';
import type { TaskEvent } from '../../src/domain/task-event.js';
import type { User } from '../../src/domain/user.js';

export class InMemoryTaskRepository implements TaskRepository {
  readonly tasks = new Map<string, TaskState>();
  readonly events: TaskEvent[] = [];

  async add(task: Task): Promise<void> {
    this.tasks.set(task.snapshot().id, task.snapshot());
    this.events.push(...task.pendingEvents());
  }

  async update(task: Task): Promise<void> {
    await this.add(task);
  }

  async remove(task: Task): Promise<void> {
    this.tasks.delete(task.snapshot().id);
    this.events.push(...task.pendingEvents());
  }

  async find(id: string, ownerId: string): Promise<Task | null> {
    const state = this.tasks.get(id);
    return state?.ownerId === ownerId ? Task.restore(state) : null;
  }

  async list({ ownerId, status, limit, offset }: TaskQuery): Promise<TaskPage> {
    const matches = [...this.tasks.values()].filter(
      (task) => task.ownerId === ownerId && (!status || task.status === status),
    );
    return { items: matches.slice(offset, offset + limit), total: matches.length };
  }
}

export class InMemoryReportRepository implements ReportRepository {
  private readonly reports = new Map<string, Report>();
  readonly events: ReportRequestedEvent[] = [];

  async add(report: Report, event: ReportRequestedEvent): Promise<void> {
    this.reports.set(report.id, report);
    this.events.push(event);
  }

  async find(id: string, ownerId: string): Promise<Report | null> {
    const report = this.reports.get(id);
    return report?.ownerId === ownerId ? report : null;
  }
}

export class InMemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, User>();

  async add(user: User): Promise<void> {
    if (this.users.has(user.email)) throw new EmailAlreadyRegisteredError();
    this.users.set(user.email, user);
  }

  async findByEmail(email: string): Promise<User | null> {
    return this.users.get(email) ?? null;
  }
}
