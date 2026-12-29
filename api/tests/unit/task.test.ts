import { describe, expect, it } from 'vitest';
import { Task } from '../../src/domain/task.js';

const NINE = new Date('2026-01-01T09:00:00Z');
const TEN = new Date('2026-01-01T10:00:00Z');
const newTask = () => Task.create({ ownerId: 'user-1', title: 'Demo', description: '' }, NINE);
const stored = () => Task.restore(newTask().snapshot());

describe('Task', () => {
  it('starts pending and announces its creation', () => {
    const task = newTask();

    expect(task.snapshot()).toMatchObject({ status: 'pending', version: 1, completedAt: null });
    expect(task.pendingEvents()).toMatchObject([
      { type: 'task.created', occurredAt: NINE.toISOString(), task: { status: 'pending' } },
    ]);
  });

  it('records when it was completed', () => {
    const task = stored();
    task.changeStatus('completed', TEN);

    expect(task.snapshot()).toMatchObject({ completedAt: TEN, updatedAt: TEN, version: 2 });
    expect(task.pendingEvents()).toMatchObject([
      { type: 'task.status_changed', task: { version: 2, completedAt: TEN.toISOString() } },
    ]);
  });

  it('forgets the completion date when it is reopened', () => {
    const task = stored();
    task.changeStatus('completed', TEN);
    task.changeStatus('in_progress', TEN);

    expect(task.snapshot()).toMatchObject({ status: 'in_progress', completedAt: null });
  });

  it('does nothing when the status is the same', () => {
    const task = stored();
    task.changeStatus('pending', TEN);

    expect(task.snapshot()).toMatchObject({ version: 1, updatedAt: NINE });
    expect(task.pendingEvents()).toEqual([]);
  });

  it('announces its deletion with a newer version', () => {
    const task = stored();
    task.delete(TEN);

    expect(task.pendingEvents()).toMatchObject([{ type: 'task.deleted', task: { version: 2 } }]);
  });

  it('remembers the version it was loaded with, however many changes follow', () => {
    const task = stored();
    task.changeStatus('in_progress', TEN);
    task.changeStatus('completed', TEN);

    expect(task.loadedVersion).toBe(1);
    expect(task.snapshot().version).toBe(3);
  });
});
