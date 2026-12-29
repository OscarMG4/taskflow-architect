import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthService } from '../../src/application/auth-service.js';
import { ReportService } from '../../src/application/report-service.js';
import { TaskService } from '../../src/application/task-service.js';
import { createApp } from '../../src/http/app.js';
import { JwtTokenService } from '../../src/infrastructure/security/jwt-token-service.js';
import { ScryptPasswordHasher } from '../../src/infrastructure/security/scrypt-password-hasher.js';
import {
  InMemoryReportRepository,
  InMemoryTaskRepository,
  InMemoryUserRepository,
} from '../support/in-memory-repositories.js';

const PASSWORD = 'correct-password';
let app: Express;
let generatedReport: string | null;
let checkReady: () => Promise<unknown>;

beforeEach(() => {
  const tokens = new JwtTokenService('a'.repeat(32), 60);
  checkReady = async () => {};
  generatedReport = null;
  app = createApp({
    auth: new AuthService(new InMemoryUserRepository(), new ScryptPasswordHasher(), tokens),
    tasks: new TaskService(new InMemoryTaskRepository(), () => new Date()),
    reports: new ReportService(
      new InMemoryReportRepository(),
      { read: async () => generatedReport },
      () => new Date(),
    ),
    tokens,
    checkReady: () => checkReady(),
  });
});

async function signUp(email: string): Promise<string> {
  await request(app).post('/auth/register').send({ email, password: PASSWORD }).expect(201);
  const { body } = await request(app).post('/auth/login').send({ email, password: PASSWORD });
  return `Bearer ${body.token}`;
}

describe('authentication', () => {
  it('never returns the password hash', async () => {
    const { body } = await request(app)
      .post('/auth/register')
      .send({ email: 'Ana@Example.com', password: PASSWORD });
    expect(body).toEqual({ id: expect.any(String), email: 'ana@example.com' });
  });

  it('rejects an email that is already registered, whatever its case', async () => {
    await signUp('ana@example.com');
    const { status, body } = await request(app)
      .post('/auth/register')
      .send({ email: 'ANA@example.com', password: PASSWORD });
    expect([status, body.error.code]).toEqual([409, 'EMAIL_ALREADY_REGISTERED']);
  });

  it('answers the same for an unknown email and a wrong password', async () => {
    await signUp('ana@example.com');
    const login = (email: string) =>
      request(app).post('/auth/login').send({ email, password: 'wrong-password' });

    const wrongPassword = await login('ana@example.com');
    const unknownEmail = await login('nobody@example.com');

    expect(wrongPassword.status).toBe(401);
    expect(unknownEmail.status).toBe(401);
    expect(unknownEmail.body).toEqual(wrongPassword.body);
  });

  it.each([undefined, 'Bearer', 'Bearer not-a-token', 'Basic abc'])(
    'rejects the authorization header %s',
    async (header) => {
      const call = request(app).get('/tasks');
      const { status, body } = await (header ? call.set('Authorization', header) : call);
      expect([status, body.error.code]).toEqual([401, 'INVALID_TOKEN']);
    },
  );
});

describe('tasks', () => {
  let ana: string;

  beforeEach(async () => {
    ana = await signUp('ana@example.com');
  });

  const create = async (title = 'Demo') => {
    const { body } = await request(app)
      .post('/tasks')
      .set('Authorization', ana)
      .send({ title })
      .expect(201);
    return body;
  };

  it('creates, completes, lists and deletes', async () => {
    const task = await create();
    expect(task).toMatchObject({ title: 'Demo', description: '', status: 'pending' });
    expect(task).not.toHaveProperty('ownerId');

    await request(app)
      .patch(`/tasks/${task.id}/status`)
      .set('Authorization', ana)
      .send({ status: 'completed' })
      .expect(200);

    const list = () => request(app).get('/tasks?status=completed').set('Authorization', ana);
    expect((await list()).body).toMatchObject({ total: 1, items: [{ id: task.id }] });

    await request(app).delete(`/tasks/${task.id}`).set('Authorization', ana).expect(204);
    expect((await list()).body).toMatchObject({ total: 0, items: [] });
  });

  it("hides one user's tasks from another", async () => {
    const task = await create();
    const luis = await signUp('luis@example.com');

    const list = await request(app).get('/tasks').set('Authorization', luis);
    expect(list.body.items).toEqual([]);
    await request(app).delete(`/tasks/${task.id}`).set('Authorization', luis).expect(404);
  });

  it('says which field is invalid', async () => {
    const { status, body } = await request(app)
      .post('/tasks')
      .set('Authorization', ana)
      .send({ title: '   ' });
    expect(status).toBe(400);
    expect(body.error).toMatchObject({ code: 'VALIDATION_ERROR', details: [{ field: 'title' }] });
  });

  it.each(['status=done', 'limit=0', 'limit=101', 'offset=-1'])(
    'rejects the query %s',
    async (query) => {
      await request(app).get(`/tasks?${query}`).set('Authorization', ana).expect(400);
    },
  );

  it('rejects an id that is not a uuid', async () => {
    await request(app).delete('/tasks/1').set('Authorization', ana).expect(400);
  });
});

describe('reports', () => {
  it('accepts the request, then serves the file once the worker has generated it', async () => {
    const ana = await signUp('ana@example.com');
    const { body } = await request(app)
      .post('/reports')
      .set('Authorization', ana)
      .send({ format: 'csv' })
      .expect(202);
    const download = () => request(app).get(`/reports/${body.id}`).set('Authorization', ana);

    const early = await download();
    expect([early.status, early.body.error.code]).toEqual([409, 'REPORT_NOT_READY']);

    generatedReport = 'metric,value\n';
    const ready = await download();
    expect([ready.status, ready.text]).toEqual([200, 'metric,value\n']);
    expect(ready.headers['content-type']).toMatch('text/csv');
  });

  it("does not serve another user's report", async () => {
    const ana = await signUp('ana@example.com');
    const luis = await signUp('luis@example.com');
    const { body } = await request(app).post('/reports').set('Authorization', ana).expect(202);
    generatedReport = '{}';

    await request(app).get(`/reports/${body.id}`).set('Authorization', luis).expect(404);
  });

  it('rejects an unknown format', async () => {
    const ana = await signUp('ana@example.com');
    await request(app)
      .post('/reports')
      .set('Authorization', ana)
      .send({ format: 'pdf' })
      .expect(400);
  });
});

describe('unexpected situations', () => {
  it('answers 400 to malformed JSON', async () => {
    const { status, body } = await request(app)
      .post('/auth/login')
      .set('Content-Type', 'application/json')
      .send('{"email":');
    expect([status, body.error.code]).toEqual([400, 'BAD_REQUEST']);
  });

  it('does not leak internal details when something breaks', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    checkReady = async () => {
      throw new Error('connection to 10.0.0.5 refused');
    };

    const { status, body } = await request(app).get('/ready');

    expect(status).toBe(500);
    expect(body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected error' } });
    expect(log).toHaveBeenCalledOnce();
    log.mockRestore();
  });

  it('stays alive when the database is down, because a restart would not fix it', async () => {
    checkReady = async () => {
      throw new Error('database is down');
    };
    await request(app).get('/live').expect(200, { status: 'ok' });
  });
});
