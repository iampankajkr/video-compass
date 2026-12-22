import { useEffect, useMemo, useRef, useState } from 'react';
import type { TranscriptSegment } from '../../domain/transcript';
import type { TranscriptState } from '../state/panelReducer';
import { transcriptToText } from '../utils/exportGuide';
import { formatTime } from '../utils/formatTime';
import { CopyButton } from './CopyButton';
import { Notice } from './Notice';

function highlight(text: string, needle: string) {
  if (!needle) return text;
  const start = text.toLocaleLowerCase().indexOf(needle);
  if (start < 0) return text;
  const end = start + needle.length;
  return (
    <>
      {text.slice(0, start)}
      <mark>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  );
}

export function TranscriptTab({
  transcript,
  currentMs,
  onLoad,
  onSeek,
  onSettings,
}: {
  transcript: TranscriptState;
  currentMs: number | null;
  onLoad(): void;
  onSeek(ms: number): void;
  onSettings(): void;
}) {
  useEffect(() => {
    if (transcript.status === 'idle') onLoad();
  }, [onLoad, transcript.status]);

  if (transcript.status === 'failed') {
    return <Notice error={transcript.error} onRetry={onLoad} onSettings={onSettings} />;
  }
  if (transcript.status !== 'ready') {
    return (
      <div className="skeleton" role="status" aria-label="Loading transcript">
        <span />
        <span />
        <span />
        <span />
      </div>
    );
  }
  return <Lines segments={transcript.segments} currentMs={currentMs} onSeek={onSeek} />;
}

function Lines({
  segments,
  currentMs,
  onSeek,
}: {
  segments: TranscriptSegment[];
  currentMs: number | null;
  onSeek(ms: number): void;
}) {
  const [query, setQuery] = useState('');
  const [following, setFollowing] = useState(true);
  const currentRow = useRef<HTMLLIElement>(null);
  const needle = query.trim().toLocaleLowerCase();
  const shown = useMemo(
    () =>
      needle ? segments.filter(({ text }) => text.toLocaleLowerCase().includes(needle)) : segments,
    [needle, segments],
  );
  const currentId =
    currentMs === null ? null : segments.findLast(({ startMs }) => startMs <= currentMs)?.id;

  useEffect(() => {
    if (following && !needle) currentRow.current?.scrollIntoView?.({ block: 'center' });
  }, [currentId, following, needle]);

  return (
    <section className="transcript">
      <div className="transcript-tools">
        <input
          type="search"
          aria-label="Search transcript"
          placeholder="Search what was said"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <CopyButton label="Copy" text={() => transcriptToText(segments)} />
      </div>
      {needle ? (
        <p className="hint" role="status">
          {shown.length === 0
            ? `Nobody says “${query.trim()}” in this video.`
            : `${shown.length} ${shown.length === 1 ? 'match' : 'matches'}`}
        </p>
      ) : null}
      <ol
        className="lines"
        onWheel={() => setFollowing(false)}
        onTouchMove={() => setFollowing(false)}
      >
        {shown.map((segment) => (
          <li
            key={segment.id}
            ref={segment.id === currentId ? currentRow : undefined}
            className={segment.id === currentId ? 'current' : ''}
          >
            <button
              type="button"
              onClick={() => onSeek(segment.startMs)}
              aria-label={`Jump to ${formatTime(segment.startMs)}`}
            >
              {formatTime(segment.startMs)}
            </button>
            <p>{highlight(segment.text, needle)}</p>
          </li>
        ))}
      </ol>
      {!following && !needle && currentId ? (
        <button className="button primary follow" type="button" onClick={() => setFollowing(true)}>
          Follow the video
        </button>
      ) : null}
    </section>
  );
}
