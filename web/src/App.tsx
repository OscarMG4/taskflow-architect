import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useMemo } from 'react';
import { createApiClient } from './api/client';
import { ApiError } from './api/errors';
import { AuthForm } from './components/AuthForm';
import { ReportPanel } from './components/ReportPanel';
import { TaskBoard } from './components/TaskBoard';
import { useSession } from './session';

function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        retry: (failures, error) =>
          failures < 2 && error instanceof ApiError && error.code === 'UNAVAILABLE',
      },
    },
  });
}

export function App() {
  const { token, expired, start, end } = useSession();
  const api = useMemo(() => createApiClient(token, () => end('expired')), [token, end]);
  // biome-ignore lint/correctness/useExhaustiveDependencies: a new session must not see the previous user's cache
  const queryClient = useMemo(createQueryClient, [token]);

  return (
    <QueryClientProvider client={queryClient}>
      <header className="topbar">
        <h1>TaskFlow</h1>
        {token && (
          <button type="button" className="secondary" onClick={() => end('logout')}>
            Cerrar sesión
          </button>
        )}
      </header>
      <main>
        {token ? (
          <>
            <TaskBoard api={api} />
            <ReportPanel api={api} />
          </>
        ) : (
          <AuthForm api={api} sessionExpired={expired} onLogin={start} />
        )}
      </main>
    </QueryClientProvider>
  );
}
