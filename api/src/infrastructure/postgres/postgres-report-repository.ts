import type pg from 'pg';
import type { ReportRepository } from '../../application/ports.js';
import type { Report, ReportRequestedEvent } from '../../domain/report.js';
import { inTransaction } from './database.js';
import { storeEvents } from './outbox.js';

export class PostgresReportRepository implements ReportRepository {
  constructor(private readonly pool: pg.Pool) {}

  async add(report: Report, event: ReportRequestedEvent): Promise<void> {
    await inTransaction(this.pool, async (client) => {
      await client.query(
        'INSERT INTO reports (id, owner_id, format, requested_at) VALUES ($1, $2, $3, $4)',
        [report.id, report.ownerId, report.format, report.requestedAt],
      );
      await storeEvents(client, [event]);
    });
  }

  async find(id: string, ownerId: string): Promise<Report | null> {
    const { rows } = await this.pool.query<Report>(
      `SELECT id, owner_id AS "ownerId", format, requested_at AS "requestedAt"
       FROM reports WHERE id = $1 AND owner_id = $2`,
      [id, ownerId],
    );
    return rows[0] ?? null;
  }
}
