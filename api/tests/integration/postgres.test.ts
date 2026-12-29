import { randomUUID } from 'node:crypto';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../../src/config.js';
import { EmailAlreadyRegisteredError, TaskConflictError } from '../../src/domain/errors.js';
import { reportRequested } from '../../src/domain/report.js';
import { Task } from '../../src/domain/task.js';
import { createPool, migrate } from '../../src/infrastructure/postgres/database.js';
import { OutboxRelay } from '../../src/infrastructure/postgres/outbox-relay.js';
import { PostgresReportRepository } from '../../src/infrastructure/postgres/postgres-report-repository.js';
import { PostgresTaskRepository } from '../../src/infrastructure/postgres/postgres-task-repository.js';
import { PostgresUserRepository } from '../../src/infrastructure/postgres/postgres-user-repository.js';

// in CI a missing database must fail, not pass unnoticed
const isSkipped = !process.env.DB_HOST && !process.env.CI;
if (isSkipped)
  console.warn('PostgreSQL tests skipped: set DB_HOST, DB_NAME, DB_USER and DB_PASSWORD');
const suite = describe.skipIf(isSkipped);

const pool = createPool(
  loadConfig({
    DB_HOST: 'unused',
    DB_NAME: 'unused',
    DB_USER: 'unused',
    DB_PASSWORD: 'unused',
    JWT_SECRET: 'x'.repeat(32),
    RABBITMQ_HOST: 'unused',
    RABBITMQ_USER: 'unused',
    RABBITMQ_PASSWORD: 'unused',
    REPORTS_DIR: 'unused',
    ...process.env,
  }),
);
const tasks = new PostgresTaskRepository(pool);
const users = new PostgresUserRepository(pool);
const NOW = new Date('2026-01-01T09:00:00Z');
let ownerId: string;

beforeAll(() => migrate(pool));
afterAll(() => pool.end());

beforeEach(async () => {
  ownerId = randomUUID();
  await users.add({ id: ownerId, email: `${ownerId}@example.com`, passwordHash: 'hash' });
});

const newTask = (now = NOW) => Task.create({ ownerId, title: 'Demo', description: '' }, now);

async function load(id: string): Promise<Task> {
  const task = await tasks.find(id, ownerId);
  if (!task) throw new Error('Task should exist');
  return task;
}

async function outboxTypes(taskId: string): Promise<string[]> {
  const { rows } = await pool.query<{ type: string }>(
    `SELECT type FROM outbox WHERE payload->'task'->>'id' = $1 ORDER BY position`,
    [taskId],
  );
  return rows.map((row) => row.type);
}

suite('PostgresTaskRepository', () => {
  it('returns a task exactly as it was stored', async () => {
    const task = newTask();
    await tasks.add(task);
    expect((await load(task.snapshot().id)).snapshot()).toEqual(task.snapshot());
  });

  it('stores one outbox event per change', async () => {
    const { id } = await addTask();
    const task = await load(id);
    task.changeStatus('completed', NOW);
    await tasks.update(task);
    const completed = await load(id);
    completed.delete(NOW);
    await tasks.remove(completed);

    expect(await tasks.find(id, ownerId)).toBeNull();
    expect(await outboxTypes(id)).toEqual(['task.created', 'task.status_changed', 'task.deleted']);
  });

  it('does not keep the task if its event cannot be stored', async () => {
    const task = newTask();
    const eventId = task.pendingEvents()[0]?.id;
    await pool.query(`INSERT INTO outbox (event_id, type, payload) VALUES ($1, 'taken', '{}')`, [
      eventId,
    ]);

    await expect(tasks.add(task)).rejects.toThrow(/outbox/);
    expect(await tasks.find(task.snapshot().id, ownerId)).toBeNull();
  });

  it('lets only one of two simultaneous changes win', async () => {
    const { id } = await addTask();
    const [first, second] = [await load(id), await load(id)];
    first.changeStatus('completed', NOW);
    second.delete(NOW);

    const results = await Promise.allSettled([tasks.update(first), tasks.remove(second)]);

    const rejected = results.filter((result) => result.status === 'rejected');
    expect(rejected).toHaveLength(1);
    expect(rejected[0]?.reason).toBeInstanceOf(TaskConflictError);
    expect(await outboxTypes(id)).toHaveLength(2);
  });

  it('filters, sorts by newest and paginates', async () => {
    const ids: string[] = [];
    for (const minute of [1, 2, 3]) {
      const task = newTask(new Date(Date.UTC(2026, 0, 1, 9, minute)));
      await tasks.add(task);
      ids.push(task.snapshot().id);
    }

    const page = await tasks.list({ ownerId, limit: 2, offset: 0 });
    expect(page.total).toBe(3);
    expect(page.items.map((task) => task.id)).toEqual([ids[2], ids[1]]);
    expect(await tasks.list({ ownerId, status: 'completed', limit: 2, offset: 0 })).toEqual({
      items: [],
      total: 0,
    });
  });

  async function addTask() {
    const task = newTask();
    await tasks.add(task);
    return task.snapshot();
  }
});

suite('PostgresReportRepository', () => {
  it('stores the report together with its request event', async () => {
    const reports = new PostgresReportRepository(pool);
    const report = { id: randomUUID(), ownerId, format: 'csv' as const, requestedAt: NOW };
    await reports.add(report, reportRequested(report));

    expect(await reports.find(report.id, ownerId)).toEqual(report);
    expect(await reports.find(report.id, randomUUID())).toBeNull();
    const { rows } = await pool.query(
      `SELECT type FROM outbox WHERE payload->'report'->>'id' = $1`,
      [report.id],
    );
    expect(rows).toEqual([{ type: 'report.requested' }]);
  });
});

suite('OutboxRelay', () => {
  it('keeps events that could not be published and sends them once, in order', async () => {
    await pool.query('UPDATE outbox SET published_at = now()');
    const task = newTask();
    task.changeStatus('completed', NOW);
    await tasks.add(task);
    const published: string[] = [];
    let brokerIsDown = true;
    const relay = new OutboxRelay(pool, {
      publish: async (events) => {
        if (brokerIsDown) throw new Error('broker is down');
        published.push(...events.map((event) => event.type));
      },
    });

    await expect(relay.publishPending()).rejects.toThrow('broker is down');
    brokerIsDown = false;

    expect(await relay.publishPending()).toBe(2);
    expect(await relay.publishPending()).toBe(0);
    expect(published).toEqual(['task.created', 'task.status_changed']);
  });

  it('never lets a second relay overtake the one that is publishing', async () => {
    await pool.query('UPDATE outbox SET published_at = now()');
    const published: string[] = [];
    const publishing = Promise.withResolvers<void>();
    const brokerConfirms = Promise.withResolvers<void>();
    const slow = new OutboxRelay(pool, {
      publish: async (events) => {
        publishing.resolve();
        await brokerConfirms.promise;
        published.push(...events.map((event) => event.type));
      },
    });
    const fast = new OutboxRelay(pool, {
      publish: async (events) => {
        published.push(...events.map((event) => event.type));
      },
    });

    await tasks.add(newTask());
    const slowBatch = slow.publishPending();
    await publishing.promise;
    const report = { id: randomUUID(), ownerId, format: 'csv' as const, requestedAt: NOW };
    await new PostgresReportRepository(pool).add(report, reportRequested(report));
    const overtaken = await fast.publishPending();
    brokerConfirms.resolve();
    await slowBatch;
    await fast.publishPending();

    expect(overtaken).toBe(0);
    expect(published).toEqual(['task.created', 'report.requested']);
  });
});

suite('PostgresUserRepository', () => {
  it('reports a repeated email as a domain error', async () => {
    const user = { id: randomUUID(), email: `${ownerId}@example.com`, passwordHash: 'hash' };
    await expect(users.add(user)).rejects.toThrow(EmailAlreadyRegisteredError);
  });
});
