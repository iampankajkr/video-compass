import { useMemo, useState } from 'react';
import type { TranscriptSegment } from '../../domain/transcript';
import { formatTime } from '../utils/formatTime';

export function TranscriptView({
  segments,
  onSeek,
}: {
  segments: TranscriptSegment[];
  onSeek(ms: number): void;
}) {
  const [query, setQuery] = useState('');
  const filtered = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase();
    return needle
      ? segments.filter((segment) => segment.text.toLocaleLowerCase().includes(needle))
      : segments;
  }, [query, segments]);
  return (
    <section className="transcript-view">
      <label className="search-field">
        <span>Search transcript</span>
        <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      {filtered.length ? (
        <ol className="transcript-list">
          {filtered.map((segment) => (
            <li key={segment.id}>
              <button type="button" onClick={() => onSeek(segment.startMs)}>
                {formatTime(segment.startMs)}
              </button>
              <p>{segment.text}</p>
            </li>
          ))}
        </ol>
      ) : (
        <p className="empty-search">No transcript lines match “{query}”.</p>
      )}
    </section>
  );
}
