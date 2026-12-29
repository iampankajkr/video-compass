import type { AppError } from '../../domain/errors';
import { describeError } from '../utils/describeError';

export function ErrorDetail({ error }: { error: AppError }) {
  return error.detail ? <p className="error-detail">{error.detail}</p> : null;
}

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
  const offersOtherModel =
    error.code === 'PROVIDER_UNAVAILABLE' || error.code === 'PROVIDER_BAD_REQUEST';
  return (
    <div className="notice" role="alert">
      <p className="notice-title">{title}</p>
      <p>{help}</p>
      <ErrorDetail error={error} />
      <div className="notice-actions">
        {action === 'retry' ? (
          <button className="button" type="button" onClick={onRetry}>
            Try again
          </button>
        ) : null}
        {action === 'settings' || offersOtherModel ? (
          <button className="button" type="button" onClick={onSettings}>
            {action === 'settings' ? 'Open settings' : 'Change model'}
          </button>
        ) : null}
      </div>
    </div>
  );
}
