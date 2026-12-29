import { fileURLToPath } from 'node:url';
import { runner } from 'node-pg-migrate';
import pg from 'pg';
import type { Config } from '../../config.js';

export function createPool(config: Config): pg.Pool {
  const pool = new pg.Pool({
    host: config.DB_HOST,
    port: config.DB_PORT,
    database: config.DB_NAME,
    user: config.DB_USER,
    password: config.DB_PASSWORD,
    connectionTimeoutMillis: 5000,
  });
  // Without a listener, losing an idle connection would crash the process. Only the message is
  // logged because pg attaches the whole client, connection settings included, to the error.
  pool.on('error', (error) => console.error(`Idle database connection failed: ${error.message}`));
  return pool;
}

export async function migrate(pool: pg.Pool): Promise<void> {
  const client = await pool.connect();
  try {
    await runner({
      dbClient: client,
      dir: fileURLToPath(new URL('../../../migrations', import.meta.url)),
      direction: 'up',
      migrationsTable: 'schema_migrations',
      log: () => {},
    });
  } finally {
    client.release();
  }
}

export async function inTransaction<T>(
  pool: pg.Pool,
  work: (client: pg.PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  let failure: Error | undefined;
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK').catch((rollbackError: Error) => {
      failure = rollbackError;
    });
    throw error;
  } finally {
    // A connection that could not roll back is discarded instead of reused.
    client.release(failure);
  }
}
