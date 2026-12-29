import type pg from 'pg';
import type { OutboxEvent } from '../../application/ports.js';

export async function storeEvents(
  client: pg.PoolClient,
  events: readonly OutboxEvent[],
): Promise<void> {
  for (const event of events) {
    await client.query('INSERT INTO outbox (event_id, type, payload) VALUES ($1, $2, $3)', [
      event.id,
      event.type,
      event,
    ]);
  }
}
