import type { AppError } from '../../domain/errors';

export function ErrorState({
  error,
  onRetry,
  onSettings,
}: {
  error: AppError;
  onRetry(): void;
  onSettings(): void;
}) {
  const settingsError = ['KEY_MISSING', 'KEY_INVALID', 'PROVIDER_PERMISSION_MISSING'].includes(
    error.code,
  );
  return (
    <section className="error-card" role="alert">
      <p className="eyebrow">Couldn&apos;t create this guide</p>
      <h2>{error.message}</h2>
      <p>
        {error.code.startsWith('CAPTION')
          ? 'Try another caption track or a different video.'
          : 'Your video and transcript remain in the browser unless you try again.'}
      </p>
      <button
        className="primary-button"
        type="button"
        onClick={settingsError ? onSettings : onRetry}
      >
        {settingsError ? 'Open settings' : 'Try again'}
      </button>
    </section>
  );
}
