import express, { type Express } from 'express';
import type { AuthService } from '../application/auth-service.js';
import type { TokenService } from '../application/ports.js';
import type { TaskService } from '../application/task-service.js';
import { authRoutes } from './auth-routes.js';
import { authenticate } from './authenticate.js';
import { errorHandler, notFound } from './error-handler.js';
import { taskRoutes } from './task-routes.js';

export interface AppDependencies {
  readonly auth: AuthService;
  readonly tasks: TaskService;
  readonly tokens: TokenService;
  readonly checkHealth: () => Promise<unknown>;
}

export function createApp({ auth, tasks, tokens, checkHealth }: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json({ limit: '32kb' }));

  app.get('/health', async (_req, res) => {
    await checkHealth();
    res.json({ status: 'ok' });
  });
  app.use('/auth', authRoutes(auth));
  app.use('/tasks', authenticate(tokens), taskRoutes(tasks));

  app.use(notFound);
  app.use(errorHandler);
  return app;
}
