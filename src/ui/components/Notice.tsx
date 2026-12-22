import type { AppError } from '../../domain/errors';
import { describeError } from '../utils/describeError';

export function Notice({
  error,
  onRetry,
  onSettings,
}: {
  error: AppError;
  onRetry(): void;
  onSettings(): void;
}) {
  const { title, help, action } = describeError(error);
  return (
    <div className="notice" role="alert">
      <p className="notice-title">{title}</p>
      <p>{help}</p>
      {action ? (
        <button
          className="button"
          type="button"
          onClick={action === 'retry' ? onRetry : onSettings}
        >
          {action === 'retry' ? 'Try again' : 'Open settings'}
        </button>
      ) : null}
    </div>
  );
}
