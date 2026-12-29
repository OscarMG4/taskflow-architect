import { useCallback, useState } from 'react';

const STORAGE_KEY = 'taskflow.token';

export function useSession() {
  const [token, setToken] = useState(() => sessionStorage.getItem(STORAGE_KEY));
  const [expired, setExpired] = useState(false);

  const start = useCallback((newToken: string) => {
    sessionStorage.setItem(STORAGE_KEY, newToken);
    setExpired(false);
    setToken(newToken);
  }, []);

  const end = useCallback((reason: 'logout' | 'expired') => {
    sessionStorage.removeItem(STORAGE_KEY);
    setExpired(reason === 'expired');
    setToken(null);
  }, []);

  return { token, expired, start, end };
}
