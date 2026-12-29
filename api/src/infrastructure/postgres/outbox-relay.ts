import { setTimeout as delay } from 'node:timers/promises';
import type pg from 'pg';
import { inTransaction } from './database.js';
import type { OutboxEvent } from './outbox.js';

const BATCH_SIZE = 100;
const POLL_INTERVAL_MS = 500;
const RETRY_INTERVAL_MS = 3000;
const RELAY_LOCK = 7_301;

export interface EventPublisher {
  publish(events: readonly OutboxEvent[]): Promise<void>;
}

export class OutboxRelay {
  private readonly stopping = new AbortController();
  private running: Promise<void> = Promise.resolve();

  constructor(
    private readonly pool: pg.Pool,
    private readonly publisher: EventPublisher,
  ) {}

  start(): void {
    this.running = this.run();
  }

  async stop(): Promise<void> {
    this.stopping.abort();
    await this.running;
  }

  async publishPending(): Promise<number> {
    return inTransaction(this.pool, async (client) => {
      // one relay at a time across every replica, or a report could overtake earlier changes
      const lock = await client.query<{ acquired: boolean }>(
        'SELECT pg_try_advisory_xact_lock($1) AS acquired',
        [RELAY_LOCK],
      );
      if (!lock.rows[0]?.acquired) return 0;

      const { rows } = await client.query<{ position: string; payload: OutboxEvent }>(
        `SELECT position, payload FROM outbox WHERE published_at IS NULL
         ORDER BY position LIMIT $1`,
        [BATCH_SIZE],
      );
      if (rows.length === 0) return 0;

      await this.publisher.publish(rows.map((row) => row.payload));
      await client.query('UPDATE outbox SET published_at = now() WHERE position = ANY($1)', [
        rows.map((row) => row.position),
      ]);
      return rows.length;
    });
  }

  private async run(): Promise<void> {
    while (!this.stopping.signal.aborted) {
      let wait = POLL_INTERVAL_MS;
      try {
        if ((await this.publishPending()) === BATCH_SIZE) wait = 0;
      } catch (error) {
        wait = RETRY_INTERVAL_MS;
        const reason = error instanceof Error ? error.message : String(error);
        console.error(`Events stay in the outbox, retrying in ${wait} ms: ${reason}`);
      }
      await delay(wait, undefined, { signal: this.stopping.signal }).catch(() => {});
    }
  }
}
