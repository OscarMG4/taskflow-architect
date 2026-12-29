import type { FormEvent } from 'react';
import type { NewTask } from '../api/types';

interface Props {
  onCreate: (task: NewTask) => Promise<unknown>;
  isPending: boolean;
}

export function TaskForm({ onCreate, isPending }: Props) {
  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    onCreate({
      title: String(data.get('title')),
      description: String(data.get('description')),
    }).then(
      () => form.reset(),
      () => {},
    );
  }

  return (
    <form className="task-form" onSubmit={handleSubmit}>
      <label>
        Título
        <input name="title" maxLength={200} required />
      </label>
      <label>
        Descripción (opcional)
        <input name="description" maxLength={2000} />
      </label>
      <button type="submit" disabled={isPending}>
        {isPending ? 'Creando…' : 'Crear tarea'}
      </button>
    </form>
  );
}
