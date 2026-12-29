import { useMutation } from '@tanstack/react-query';
import { type FormEvent, useState } from 'react';
import type { ApiClient } from '../api/client';
import { ApiError } from '../api/errors';
import type { Credentials } from '../api/types';
import { ErrorMessage } from './ErrorMessage';

interface Props {
  api: ApiClient;
  sessionExpired: boolean;
  onLogin: (token: string) => void;
}

export function AuthForm({ api, sessionExpired, onLogin }: Props) {
  const [isNewAccount, setIsNewAccount] = useState(false);
  const submit = useMutation({
    mutationFn: async (credentials: Credentials) => {
      if (isNewAccount) await api.register(credentials);
      return api.login(credentials);
    },
    onSuccess: onLogin,
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    submit.mutate({ email: String(data.get('email')), password: String(data.get('password')) });
  }

  function switchMode() {
    setIsNewAccount(!isNewAccount);
    submit.reset();
  }

  const title = isNewAccount ? 'Crear cuenta' : 'Iniciar sesión';
  const expiredNotice = sessionExpired && submit.isIdle ? new ApiError('INVALID_TOKEN') : null;

  return (
    <section className="card auth">
      <h2>{title}</h2>
      <ErrorMessage error={submit.error ?? expiredNotice} />
      <form onSubmit={handleSubmit}>
        <label>
          Correo
          <input name="email" type="email" autoComplete="email" required />
        </label>
        <label>
          Contraseña
          <input
            name="password"
            type="password"
            autoComplete={isNewAccount ? 'new-password' : 'current-password'}
            minLength={isNewAccount ? 8 : undefined}
            maxLength={128}
            required
          />
        </label>
        <button type="submit" disabled={submit.isPending}>
          {submit.isPending ? 'Enviando…' : title}
        </button>
      </form>
      <button type="button" className="link" onClick={switchMode}>
        {isNewAccount ? 'Ya tengo una cuenta' : 'Crear una cuenta nueva'}
      </button>
    </section>
  );
}
