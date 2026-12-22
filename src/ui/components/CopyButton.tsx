import { useEffect, useState } from 'react';
import { Icon } from './Icon';

export function CopyButton({ label, text }: { label: string; text(): string }) {
  const [result, setResult] = useState<'copied' | 'failed' | null>(null);
  useEffect(() => {
    if (!result) return;
    const timer = window.setTimeout(() => setResult(null), 2_000);
    return () => window.clearTimeout(timer);
  }, [result]);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text());
      setResult('copied');
    } catch {
      setResult('failed');
    }
  };
  return (
    <button className="button quiet" type="button" onClick={() => void copy()}>
      <Icon name={result === 'copied' ? 'check' : 'copy'} />
      <span aria-live="polite">
        {result === 'copied' ? 'Copied' : result === 'failed' ? 'Could not copy' : label}
      </span>
    </button>
  );
}
