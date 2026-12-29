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
  /** Stores the task and its pending events atomically. */
  add(task: Task): Promise<void>;
  /** Same guarantee as `add`. Throws TaskConflictError if the task changed since it was read. */
  update(task: Task): Promise<void>;
  /** Same guarantees as `update`. */
  remove(task: Task): Promise<void>;
  /** Only finds tasks that belong to `ownerId`. */
  find(id: string, ownerId: string): Promise<Task | null>;
  list(query: TaskQuery): Promise<TaskPage>;
}

export interface UserRepository {
  /** Throws EmailAlreadyRegisteredError if the email is taken. */
  add(user: User): Promise<void>;
  findByEmail(email: string): Promise<User | null>;
}

export interface PasswordHasher {
  hash(password: string): Promise<string>;
  verify(password: string, hash: string): Promise<boolean>;
}

export interface TokenService {
  issue(userId: string): Promise<string>;
  /** Returns the user id. Throws InvalidTokenError if the token is not valid. */
  verify(token: string): Promise<string>;
}

export type Clock = () => Date;
