import { AuthService } from './application/auth-service.js';
import { ReportService } from './application/report-service.js';
import { TaskService } from './application/task-service.js';
import { loadConfig } from './config.js';
import { createApp } from './http/app.js';
import { createPool, migrate } from './infrastructure/postgres/database.js';
import { OutboxRelay } from './infrastructure/postgres/outbox-relay.js';
import { PostgresReportRepository } from './infrastructure/postgres/postgres-report-repository.js';
import { PostgresTaskRepository } from './infrastructure/postgres/postgres-task-repository.js';
import { PostgresUserRepository } from './infrastructure/postgres/postgres-user-repository.js';
import { RabbitEventPublisher } from './infrastructure/rabbitmq/rabbit-event-publisher.js';
import { JwtTokenService } from './infrastructure/security/jwt-token-service.js';
import { ScryptPasswordHasher } from './infrastructure/security/scrypt-password-hasher.js';
import { FileReportStorage } from './infrastructure/storage/file-report-storage.js';

// composition root: the only file that knows which implementation backs each interface.
const config = loadConfig(process.env);
const pool = createPool(config);
await migrate(pool);

const tokens = new JwtTokenService(config.JWT_SECRET, config.JWT_TTL_SECONDS);
const clock = () => new Date();
const app = createApp({
  auth: new AuthService(new PostgresUserRepository(pool), new ScryptPasswordHasher(), tokens),
  tasks: new TaskService(new PostgresTaskRepository(pool), clock),
  reports: new ReportService(
    new PostgresReportRepository(pool),
    new FileReportStorage(config.REPORTS_DIR),
    clock,
  ),
  tokens,
  checkHealth: () => pool.query('SELECT 1'),
});

const publisher = new RabbitEventPublisher(config);
const relay = new OutboxRelay(pool, publisher);
relay.start();

const server = app.listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(`API listening on port ${config.PORT}`);
});

function shutdown(): void {
  server.close(async () => {
    await relay.stop();
    await publisher.close();
    await pool.end();
  });
}
process.on('SIGTERM', shutdown);
process.on('SIGINT', shutdown);
