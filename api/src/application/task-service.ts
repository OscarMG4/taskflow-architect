import { TaskNotFoundError } from '../domain/errors.js';
import { type NewTask, Task, type TaskState, type TaskStatus } from '../domain/task.js';
import type { Clock, TaskPage, TaskQuery, TaskRepository } from './ports.js';

export class TaskService {
  constructor(
    private readonly tasks: TaskRepository,
    private readonly clock: Clock,
  ) {}

  async create(input: NewTask): Promise<TaskState> {
    const task = Task.create(input, this.clock());
    await this.tasks.add(task);
    return task.snapshot();
  }

  list(query: TaskQuery): Promise<TaskPage> {
    return this.tasks.list(query);
  }

  async changeStatus(id: string, ownerId: string, status: TaskStatus): Promise<TaskState> {
    const task = await this.findOwned(id, ownerId);
    task.changeStatus(status, this.clock());
    if (task.pendingEvents().length > 0) await this.tasks.update(task);
    return task.snapshot();
  }

  async delete(id: string, ownerId: string): Promise<void> {
    const task = await this.findOwned(id, ownerId);
    task.delete(this.clock());
    await this.tasks.remove(task);
  }

  private async findOwned(id: string, ownerId: string): Promise<Task> {
    const task = await this.tasks.find(id, ownerId);
    if (!task) throw new TaskNotFoundError();
    return task;
  }
}
