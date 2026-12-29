import { ApiError } from './errors';
import type {
  Credentials,
  NewTask,
  ReportFormat,
  ReportRequest,
  Task,
  TaskFilter,
  TaskPage,
  TaskStatus,
} from './types';

const BASE_URL = '/api';
const TIMEOUT_MS = 10_000;

interface RequestOptions {
  method?: string;
  body?: unknown;
  signal?: AbortSignal;
}

export type ApiClient = ReturnType<typeof createApiClient>;

export function createApiClient(token: string | null, onSessionExpired: () => void) {
  async function request(path: string, options: RequestOptions = {}): Promise<Response> {
    const { method = 'GET', body, signal } = options;
    const headers = new Headers();
    if (token) headers.set('Authorization', `Bearer ${token}`);
    if (body !== undefined) headers.set('Content-Type', 'application/json');

    const timeout = AbortSignal.timeout(TIMEOUT_MS);
    let response: Response;
    try {
      response = await fetch(`${BASE_URL}${path}`, {
        method,
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
        signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
      });
    } catch (error) {
      if (signal?.aborted) throw error;
      throw new ApiError('UNAVAILABLE');
    }

    if (response.ok) return response;
    const error = await toApiError(response);
    if (error.code === 'INVALID_TOKEN') onSessionExpired();
    throw error;
  }

  async function json<T>(path: string, options?: RequestOptions): Promise<T> {
    return (await request(path, options)).json();
  }

  return {
    register: (credentials: Credentials) =>
      request('/auth/register', { method: 'POST', body: credentials }),

    login: async (credentials: Credentials) =>
      (await json<{ token: string }>('/auth/login', { method: 'POST', body: credentials })).token,

    listTasks: ({ status, limit, offset }: TaskFilter, signal?: AbortSignal) => {
      const query = new URLSearchParams({ limit: String(limit), offset: String(offset) });
      if (status) query.set('status', status);
      return json<TaskPage>(`/tasks?${query}`, { signal });
    },

    createTask: (task: NewTask) => json<Task>('/tasks', { method: 'POST', body: task }),

    changeStatus: (id: string, status: TaskStatus) =>
      json<Task>(`/tasks/${id}/status`, { method: 'PATCH', body: { status } }),

    deleteTask: (id: string) => request(`/tasks/${id}`, { method: 'DELETE' }),

    requestReport: (format: ReportFormat) =>
      json<ReportRequest>('/reports', { method: 'POST', body: { format } }),

    downloadReport: async (id: string, signal?: AbortSignal) =>
      (await request(`/reports/${id}`, { signal })).text(),
  };
}

async function toApiError(response: Response): Promise<ApiError> {
  if (response.status === 429) return new ApiError('TOO_MANY_REQUESTS');
  if ([502, 503, 504].includes(response.status)) return new ApiError('UNAVAILABLE');
  const body = await response.json().catch(() => null);
  return new ApiError(body?.error?.code ?? 'UNKNOWN', body?.error?.details);
}
