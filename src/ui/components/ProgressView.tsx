export function ProgressView({
  stage,
  completed,
  total,
  onCancel,
}: {
  stage: string;
  completed: number;
  total: number;
  onCancel(): void;
}) {
  const percent = Math.min(100, Math.round((completed / Math.max(1, total)) * 100));
  const label =
    {
      captions: 'Reading captions',
      preparing: 'Preparing transcript',
      analyzing: 'Building your learning guide',
      validating: 'Grounding timestamps',
    }[stage] ?? 'Working';
  return (
    <section className="progress-card" aria-live="polite">
      <div className="pulse-mark" aria-hidden="true" />
      <p className="eyebrow">{label}</p>
      <h2>Finding the useful parts</h2>
      <progress value={completed} max={Math.max(1, total)} aria-label={`${label}: ${percent}%`} />
      <p>
        {completed} of {total} steps complete
      </p>
      <button type="button" onClick={onCancel}>
        Cancel
      </button>
    </section>
  );
}
