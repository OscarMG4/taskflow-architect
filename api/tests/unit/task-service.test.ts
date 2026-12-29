import { beforeEach, describe, expect, it } from 'vitest';
import { TaskService } from '../../src/application/task-service.js';
import { TaskNotFoundError } from '../../src/domain/errors.js';
import { InMemoryTaskRepository } from '../support/in-memory-repositories.js';

const NOW = new Date('2026-01-01T09:00:00Z');

describe('TaskService', () => {
  let repository: InMemoryTaskRepository;
  let service: TaskService;

  beforeEach(() => {
    repository = new InMemoryTaskRepository();
    service = new TaskService(repository, () => NOW);
  });

  const create = () => service.create({ ownerId: 'ana', title: 'Demo', description: '' });
  const eventTypes = () => repository.events.map((event) => event.type);

  it('publishes one event per change through the whole life of a task', async () => {
    const { id } = await create();
    await service.changeStatus(id, 'ana', 'completed');
    await service.delete(id, 'ana');

    expect(eventTypes()).toEqual(['task.created', 'task.status_changed', 'task.deleted']);
    expect(repository.tasks.size).toBe(0);
  });

  it('does not publish anything when the status does not change', async () => {
    const { id } = await create();
    await service.changeStatus(id, 'ana', 'pending');

    expect(eventTypes()).toEqual(['task.created']);
  });

  it("treats another user's task as if it did not exist", async () => {
    const { id } = await create();

    await expect(service.changeStatus(id, 'luis', 'completed')).rejects.toThrow(TaskNotFoundError);
    await expect(service.delete(id, 'luis')).rejects.toThrow(TaskNotFoundError);
    expect(repository.tasks.get(id)?.status).toBe('pending');
  });
});
