import { TASK_STATUSES, type Task, type TaskStatus } from '../api/types';

export const STATUS_LABELS: Record<TaskStatus, string> = {
  pending: 'Pendiente',
  in_progress: 'En curso',
  completed: 'Completada',
};

const dateFormat = new Intl.DateTimeFormat('es', { dateStyle: 'medium', timeStyle: 'short' });

interface Props {
  task: Task;
  isBusy: boolean;
  onChangeStatus: (status: TaskStatus) => void;
  onDelete: () => void;
}

export function TaskItem({ task, isBusy, onChangeStatus, onDelete }: Props) {
  return (
    <li className={`task ${task.status}`} aria-busy={isBusy}>
      <div className="task-text">
        <strong>{task.title}</strong>
        {task.description && <p>{task.description}</p>}
        <small>
          {task.completedAt
            ? `Completada el ${dateFormat.format(new Date(task.completedAt))}`
            : `Creada el ${dateFormat.format(new Date(task.createdAt))}`}
        </small>
      </div>
      <select
        aria-label={`Estado de ${task.title}`}
        value={task.status}
        disabled={isBusy}
        onChange={(event) => onChangeStatus(event.target.value as TaskStatus)}
      >
        {TASK_STATUSES.map((status) => (
          <option key={status} value={status}>
            {STATUS_LABELS[status]}
          </option>
        ))}
      </select>
      <button
        type="button"
        className="secondary"
        aria-label={`Eliminar ${task.title}`}
        disabled={isBusy}
        onClick={onDelete}
      >
        Eliminar
      </button>
    </li>
  );
}
