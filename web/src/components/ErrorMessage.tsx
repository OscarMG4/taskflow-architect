import { errorMessage } from '../api/errors';

interface Props {
  error: unknown;
  onRetry?: () => void;
}

export function ErrorMessage({ error, onRetry }: Props) {
  if (!error) return null;
  return (
    <div role="alert" className="error">
      <span>{errorMessage(error)}</span>
      {onRetry && (
        <button type="button" className="secondary" onClick={onRetry}>
          Reintentar
        </button>
      )}
    </div>
  );
}
