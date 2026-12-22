import type { ChapterSpan } from '../utils/chapters';
import { formatTime } from '../utils/formatTime';

/**
 * A map of the whole video: each block is a chapter, as wide as it is long. The chapter list below
 * offers the same jumps to keyboard and screen-reader users, so this is hidden from them.
 */
export function ChapterRail({
  spans,
  current,
  currentMs,
  durationMs,
  onSeek,
}: {
  spans: ChapterSpan[];
  current: ChapterSpan | null;
  currentMs: number | null;
  durationMs: number;
  onSeek(ms: number): void;
}) {
  const total = Math.max(1, durationMs);
  return (
    <div className="rail" aria-hidden="true">
      <div className="rail-track">
        {spans.map((span) => (
          <button
            key={span.index}
            type="button"
            tabIndex={-1}
            className={`rail-block${span.essential ? ' essential' : ''}${span === current ? ' current' : ''}`}
            style={{
              flexGrow: Math.max(1, span.untilMs - (span.index === 0 ? 0 : span.startMs)),
            }}
            title={`${formatTime(span.startMs)} ${span.title}`}
            onClick={() => onSeek(span.startMs)}
          />
        ))}
        {currentMs === null ? null : (
          <span
            className="rail-playhead"
            style={{ left: `${Math.min(100, (currentMs / total) * 100)}%` }}
          />
        )}
      </div>
      <p className="rail-now">
        {current ? `Now: ${current.title}` : 'Click a block to jump there'}
      </p>
    </div>
  );
}
