import type { Report, ReportRequestedEvent } from '../domain/report.js';
import type { Task, TaskState, TaskStatus } from '../domain/task.js';
import type { User } from '../domain/user.js';

export interface TaskQuery {
  readonly ownerId: string;
  readonly status?: TaskStatus | undefined;
  readonly limit: number;
  readonly offset: number;
}

export interface TaskPage {
  readonly items: readonly TaskState[];
  readonly total: number;
}

export interface TaskRepository {
  add(task: Task): Promise<void>;
  update(task: Task): Promise<void>;
  remove(task: Task): Promise<void>;
  find(id: string, ownerId: string): Promise<Task | null>;
  list(query: TaskQuery): Promise<TaskPage>;
}

export interface ReportRepository {
  add(report: Report, event: ReportRequestedEvent): Promise<void>;
  find(id: string, ownerId: string): Promise<Report | null>;
}

export interface ReportStorage {
  read(report: Report): Promise<string | null>;
}

export interface UserRepository {
  add(user: User): Promise<void>;
  findByEmail(email: string): Promise<User | null>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export interface TokenService {
  issue(userId: string): Promise<string>;
  verify(token: string): Promise<string>;
}

export interface OutboxEvent {
  readonly id: string;
  readonly type: string;
}

export interface EventPublisher {
  publish(events: readonly OutboxEvent[]): Promise<void>;
}

export type Clock = () => Date;
