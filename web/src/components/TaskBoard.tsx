import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { ApiClient } from '../api/client';
import { TASK_STATUSES, type TaskStatus } from '../api/types';
import { ErrorMessage } from './ErrorMessage';
import { TaskForm } from './TaskForm';
import { STATUS_LABELS, TaskItem } from './TaskItem';

const PAGE_SIZE = 10;

export function TaskBoard({ api }: { api: ApiClient }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [page, setPage] = useState(0);

  const filter = { status, limit: PAGE_SIZE, offset: page * PAGE_SIZE };
  const tasks = useQuery({
    queryKey: ['tasks', filter],
    queryFn: ({ signal }) => api.listTasks(filter, signal),
    placeholderData: keepPreviousData,
  });

  // also after an error: a conflict means that the list on screen is out of date
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['tasks'] });
  const create = useMutation({ mutationFn: api.createTask, onSettled: refresh });
  const change = useMutation({
    mutationFn: ({ id, to }: { id: string; to: TaskStatus }) => api.changeStatus(id, to),
    onSettled: refresh,
  });
  const remove = useMutation({ mutationFn: api.deleteTask, onSettled: refresh });

  const lastPage = Math.max(0, Math.ceil((tasks.data?.total ?? 0) / PAGE_SIZE) - 1);
  if (tasks.isSuccess && !tasks.isPlaceholderData && page > lastPage) setPage(lastPage);

  function filterBy(value: string) {
    setStatus(value as TaskStatus | '');
    setPage(0);
  }

  return (
    <section className="card">
      <div className="heading">
        <h2>Tareas</h2>
        <label className="inline">
          Mostrar
          <select value={status} onChange={(event) => filterBy(event.target.value)}>
            <option value="">Todas</option>
            {TASK_STATUSES.map((option) => (
              <option key={option} value={option}>
                {STATUS_LABELS[option]}
              </option>
            ))}
          </select>
        </label>
      </div>

      <TaskForm onCreate={create.mutateAsync} isPending={create.isPending} />
      <ErrorMessage error={create.error} />
      <ErrorMessage error={change.error} />
      <ErrorMessage error={remove.error} />
      <ErrorMessage error={tasks.error} onRetry={() => tasks.refetch()} />

      {tasks.isPending && <p role="status">Cargando tareas…</p>}
      {tasks.data?.total === 0 && (
        <p className="empty">
          {status ? 'No hay tareas con ese estado.' : 'Aún no tienes tareas. Crea la primera.'}
        </p>
      )}
      {tasks.data && tasks.data.items.length > 0 && (
        <ul className="tasks" aria-label="Lista de tareas">
          {tasks.data.items.map((task) => (
            <TaskItem
              key={task.id}
              task={task}
              isBusy={
                (change.isPending && change.variables.id === task.id) ||
                (remove.isPending && remove.variables === task.id)
              }
              onChangeStatus={(to) => change.mutate({ id: task.id, to })}
              onDelete={() => remove.mutate(task.id)}
            />
          ))}
        </ul>
      )}
      {lastPage > 0 && (
        <nav className="pagination" aria-label="Paginación">
          <button
            type="button"
            className="secondary"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            Anterior
          </button>
          <span>
            Página {page + 1} de {lastPage + 1}
          </span>
          <button
            type="button"
            className="secondary"
            disabled={page === lastPage}
            onClick={() => setPage(page + 1)}
          >
            Siguiente
          </button>
        </nav>
      )}
    </section>
  );
}
