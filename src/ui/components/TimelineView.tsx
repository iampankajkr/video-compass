import type { VideoChapter } from '../../domain/digest';
import { formatTime } from '../utils/formatTime';

export function TimelineView({
  chapters,
  onSeek,
}: {
  chapters: VideoChapter[];
  onSeek(ms: number): void;
}) {
  return (
    <ol className="timeline-list">
      {chapters.map((chapter, index) => (
        <li key={`${chapter.startMs}-${chapter.title}`}>
          <button
            type="button"
            className="time-button"
            onClick={() => onSeek(chapter.startMs)}
            aria-label={`Jump to ${formatTime(chapter.startMs)} — ${chapter.title}`}
          >
            {formatTime(chapter.startMs)}
          </button>
          <div>
            <p className="chapter-number">Chapter {index + 1}</p>
            <h3>{chapter.title}</h3>
            <p>{chapter.summary}</p>
            <p className="learning-outcome">Learn: {chapter.learningOutcome}</p>
          </div>
        </li>
      ))}
    </ol>
  );
}
