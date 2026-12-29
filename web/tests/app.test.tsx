import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { App } from '../src/App';

type Reply = () => Response | Promise<Response>;

const json = (status: number, body: unknown): Reply => {
  return () => new Response(JSON.stringify(body), { status });
};
const failure = (status: number, code: string) => json(status, { error: { code } });

const task = {
  id: 'task-1',
  title: 'Demo',
  description: '',
  status: 'pending',
  createdAt: '2026-01-01T09:00:00.000Z',
  completedAt: null,
};
const page = (...items: object[]) => json(200, { items, total: items.length });

let replies: Record<string, Reply[]>;
let calls: { route: string; auth: string | null; body: unknown }[];

// each route answers with its replies in order and then repeats the last one
beforeEach(() => {
  calls = [];
  replies = { 'GET /api/tasks': [page()] };
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
    const route = `${init.method} ${url.split('?')[0]}`;
    calls.push({
      route,
      auth: new Headers(init.headers).get('Authorization'),
      body: init.body ? JSON.parse(String(init.body)) : undefined,
    });
    const queue = replies[route];
    if (!queue?.[0]) throw new Error(`Unexpected request: ${route}`);
    return (queue.length > 1 ? (queue.shift() as Reply) : queue[0])();
  });
});

afterEach(() => {
  cleanup();
  sessionStorage.clear();
  vi.unstubAllGlobals();
});

function renderLoggedIn() {
  sessionStorage.setItem('taskflow.token', 'token-1');
  render(<App />);
}

async function submitCredentials(button: string) {
  await userEvent.type(screen.getByLabelText('Correo'), 'ana@example.com');
  await userEvent.type(screen.getByLabelText('Contraseña'), 'correct-password');
  await userEvent.click(screen.getByRole('button', { name: button }));
}

const alertText = async () => (await screen.findByRole('alert')).textContent;

it('explains a failed login and then lets the user in', async () => {
  replies['POST /api/auth/login'] = [
    failure(401, 'INVALID_CREDENTIALS'),
    json(200, { token: 'token-1' }),
  ];
  render(<App />);

  await submitCredentials('Iniciar sesión');
  expect(await alertText()).toMatch('El correo o la contraseña no son correctos');

  await userEvent.click(screen.getByRole('button', { name: 'Iniciar sesión' }));
  await screen.findByText(/Aún no tienes tareas/);
  expect(calls.at(-1)).toMatchObject({ route: 'GET /api/tasks', auth: 'Bearer token-1' });
});

it('logs in right after creating an account', async () => {
  replies['POST /api/auth/register'] = [json(201, {})];
  replies['POST /api/auth/login'] = [json(200, { token: 'token-1' })];
  render(<App />);

  await userEvent.click(screen.getByRole('button', { name: 'Crear una cuenta nueva' }));
  await submitCredentials('Crear cuenta');

  await screen.findByText(/Aún no tienes tareas/);
});

it('explains when the proxy limits the login attempts', async () => {
  replies['POST /api/auth/login'] = [() => new Response('<html></html>', { status: 429 })];
  render(<App />);

  await submitCredentials('Iniciar sesión');
  expect(await alertText()).toMatch('Demasiados intentos');
});

it('returns to the login when the session expires', async () => {
  replies['GET /api/tasks'] = [failure(401, 'INVALID_TOKEN')];
  renderLoggedIn();

  expect(await alertText()).toMatch('Tu sesión expiró');
  expect(screen.getByRole('button', { name: 'Iniciar sesión' })).toBeTruthy();
  expect(sessionStorage.length).toBe(0);
});

it('creates a task and shows it', async () => {
  replies['GET /api/tasks'] = [page(), page(task)];
  replies['POST /api/tasks'] = [json(201, task)];
  renderLoggedIn();

  const title = await screen.findByLabelText<HTMLInputElement>('Título');
  await userEvent.type(title, 'Demo');
  await userEvent.click(screen.getByRole('button', { name: 'Crear tarea' }));

  await screen.findByText('Demo');
  await waitFor(() => expect(title.value).toBe(''));
  expect(calls).toContainEqual(
    expect.objectContaining({ body: { title: 'Demo', description: '' } }),
  );
});

it('keeps what the user wrote when the task cannot be created', async () => {
  replies['POST /api/tasks'] = [
    json(400, { error: { code: 'VALIDATION_ERROR', details: [{ field: 'title' }] } }),
  ];
  renderLoggedIn();

  const title = await screen.findByLabelText<HTMLInputElement>('Título');
  await userEvent.type(title, 'Demo');
  await userEvent.click(screen.getByRole('button', { name: 'Crear tarea' }));

  expect(await alertText()).toMatch('Revisa estos campos: título');
  expect(title.value).toBe('Demo');
});

it('reloads the list when someone else changed the task first', async () => {
  replies['GET /api/tasks'] = [page(task), page({ ...task, status: 'in_progress' })];
  replies['PATCH /api/tasks/task-1/status'] = [failure(409, 'TASK_CONFLICT')];
  renderLoggedIn();

  const select = await screen.findByLabelText<HTMLSelectElement>('Estado de Demo');
  await userEvent.selectOptions(select, 'completed');

  expect(await alertText()).toMatch('La tarea cambió mientras la editabas');
  await waitFor(() => expect(select.value).toBe('in_progress'));
});

it('removes a deleted task from the list', async () => {
  replies['GET /api/tasks'] = [page(task), page()];
  replies['DELETE /api/tasks/task-1'] = [() => new Response(null, { status: 204 })];
  renderLoggedIn();

  await userEvent.click(await screen.findByRole('button', { name: 'Eliminar Demo' }));
  await screen.findByText(/Aún no tienes tareas/);
});

it('offers to retry when the server is down', async () => {
  replies['GET /api/tasks'] = [failure(500, 'INTERNAL_ERROR'), page(task)];
  renderLoggedIn();

  await userEvent.click(await screen.findByRole('button', { name: 'Reintentar' }));
  await screen.findByText('Demo');
  expect(screen.queryByRole('alert')).toBeNull();
});

it('waits for the worker and then shows the report', async () => {
  replies['POST /api/reports'] = [json(202, { id: 'report-1', format: 'csv' })];
  replies['GET /api/reports/report-1'] = [
    failure(409, 'REPORT_NOT_READY'),
    () => new Response('pending,7\n'),
  ];
  renderLoggedIn();

  await userEvent.selectOptions(await screen.findByLabelText('Formato'), 'csv');
  await userEvent.click(screen.getByRole('button', { name: 'Generar reporte' }));

  await screen.findByText('Generando el reporte…');
  await screen.findByText(/pending,7/, undefined, { timeout: 3000 });
  expect(screen.getByRole('button', { name: 'Descargar CSV' })).toBeTruthy();
  expect(calls).toContainEqual(expect.objectContaining({ body: { format: 'csv' } }));
});
