import { Router } from 'express';
import type { TaskService } from '../application/task-service.js';
import type { TaskState } from '../domain/task.js';
import { currentUserId } from './authenticate.js';
import { changeStatusBody, createTaskBody, listTasksQuery, taskParams } from './schemas.js';

export function taskRoutes(tasks: TaskService): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    const input = createTaskBody.parse(req.body);
    const task = await tasks.create({ ...input, ownerId: currentUserId(res) });
    res.status(201).json(toResponse(task));
  });

  router.get('/', async (req, res) => {
    const query = listTasksQuery.parse(req.query);
    const { items, total } = await tasks.list({ ...query, ownerId: currentUserId(res) });
    res.json({
      items: items.map(toResponse),
      total,
      limit: query.limit,
      offset: query.offset,
    });
  });

  router.patch('/:id/status', async (req, res) => {
    const { id } = taskParams.parse(req.params);
    const { status } = changeStatusBody.parse(req.body);
    res.json(toResponse(await tasks.changeStatus(id, currentUserId(res), status)));
  });

  router.delete('/:id', async (req, res) => {
    const { id } = taskParams.parse(req.params);
    await tasks.delete(id, currentUserId(res));
    res.status(204).end();
  });

  return router;
}

/** Keeps internal fields (owner, version) out of the public response. */
function toResponse({ ownerId, version, ...visible }: TaskState) {
  return visible;
}
