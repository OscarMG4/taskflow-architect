import type pg from 'pg';
import type { TaskPage, TaskQuery, TaskRepository } from '../../application/ports.js';
import { TaskConflictError } from '../../domain/errors.js';
import { Task, type TaskState, type TaskStatus } from '../../domain/task.js';
import { inTransaction } from './database.js';

interface TaskRow {
  id: string;
  owner_id: string;
  title: string;
  description: string;
  status: TaskStatus;
  version: number;
  created_at: Date;
  updated_at: Date;
  completed_at: Date | null;
}

export class PostgresTaskRepository implements TaskRepository {
  constructor(private readonly pool: pg.Pool) {}

  async add(task: Task): Promise<void> {
    const state = task.snapshot();
    await inTransaction(this.pool, async (client) => {
      await client.query(
        `INSERT INTO tasks (id, owner_id, title, description, status, version,
                            created_at, updated_at, completed_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          state.id,
          state.ownerId,
          state.title,
          state.description,
          state.status,
          state.version,
          state.createdAt,
          state.updatedAt,
          state.completedAt,
        ],
      );
      await this.storeEvents(client, task);
    });
  }

  async update(task: Task): Promise<void> {
    const state = task.snapshot();
    await inTransaction(this.pool, async (client) => {
      const result = await client.query(
        `UPDATE tasks SET status = $1, version = $2, updated_at = $3, completed_at = $4
         WHERE id = $5 AND version = $6`,
        [
          state.status,
          state.version,
          state.updatedAt,
          state.completedAt,
          state.id,
          this.storedVersion(task),
        ],
      );
      if (result.rowCount === 0) throw new TaskConflictError();
      await this.storeEvents(client, task);
    });
  }

  async remove(task: Task): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      const result = await client.query('DELETE FROM tasks WHERE id = $1 AND version = $2', [
        task.snapshot().id,
        this.storedVersion(task),
      ]);
      if (result.rowCount === 0) throw new TaskConflictError();
      await this.storeEvents(client, task);
    });
  }

  async find(id: string, ownerId: string): Promise<Task | null> {
    const { rows } = await this.pool.query<TaskRow>(
      'SELECT * FROM tasks WHERE id = $1 AND owner_id = $2',
      [id, ownerId],
    );
    return rows[0] ? Task.restore(toState(rows[0])) : null;
  }

  async list({ ownerId, status, limit, offset }: TaskQuery): Promise<TaskPage> {
    const filter = 'owner_id = $1 AND ($2::text IS NULL OR status = $2)';
    const [page, count] = await Promise.all([
      this.pool.query<TaskRow>(
        `SELECT * FROM tasks WHERE ${filter} ORDER BY created_at DESC, id LIMIT $3 OFFSET $4`,
        [ownerId, status, limit, offset],
      ),
      this.pool.query<{ total: number }>(
        `SELECT count(*)::int AS total FROM tasks WHERE ${filter}`,
        [ownerId, status],
      ),
    ]);
    return { items: page.rows.map(toState), total: count.rows[0]?.total ?? 0 };
  }

  /** Each pending event raised the version by one, so this is the version we read. */
  private storedVersion(task: Task): number {
    return task.snapshot().version - task.pendingEvents().length;
  }

  private async storeEvents(client: pg.PoolClient, task: Task): Promise<void> {
    for (const event of task.pendingEvents()) {
      await client.query('INSERT INTO outbox (event_id, type, payload) VALUES ($1, $2, $3)', [
        event.id,
        event.type,
        event,
      ]);
    }
  }
}

function toState(row: TaskRow): TaskState {
  return {
    id: row.id,
    ownerId: row.owner_id,
    title: row.title,
    description: row.description,
    status: row.status,
    version: row.version,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
    completedAt: row.completed_at,
  };
}
