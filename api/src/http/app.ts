import express, { type Express } from 'express';
import type { AuthService } from '../application/auth-service.js';
import type { TokenService } from '../application/ports.js';
import type { ReportService } from '../application/report-service.js';
import type { TaskService } from '../application/task-service.js';
import { authRoutes } from './auth-routes.js';
import { authenticate } from './authenticate.js';
import { errorHandler, notFound } from './error-handler.js';
import { reportRoutes } from './report-routes.js';
import { taskRoutes } from './task-routes.js';

export interface AppDependencies {
  readonly auth: AuthService;
  readonly tasks: TaskService;
  readonly reports: ReportService;
  readonly tokens: TokenService;
  readonly checkReady: () => Promise<unknown>;
}

export function createApp({ auth, tasks, reports, tokens, checkReady }: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  app.get('/live', (_req, res) => {
    res.json({ status: 'ok' });
  });
  app.get('/ready', async (_req, res) => {
    await checkReady();
    res.json({ status: 'ok' });
  });
  app.use('/auth', authRoutes(auth));
  app.use('/tasks', authenticate(tokens), taskRoutes(tasks));
  app.use('/reports', authenticate(tokens), reportRoutes(reports));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
