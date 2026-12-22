import type { VideoDigest } from '../../domain/digest';
import { formatDuration } from '../utils/formatTime';
import { Icon } from './Icon';

const dateFormat = new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'short' });

export function Library({
  guides,
  onOpen,
  onRemove,
}: {
  guides: VideoDigest[];
  onOpen(videoId: string): void;
  onRemove(videoId: string): void;
}) {
  if (guides.length === 0) {
    return <p className="hint">Guides you create are saved here, on this computer only.</p>;
  }
  return (
    <ul className="library">
      {guides.map(({ video, generatedAt }) => (
        <li key={video.videoId}>
          <button className="library-item" type="button" onClick={() => onOpen(video.videoId)}>
            <span className="library-title">{video.title}</span>
            <span className="hint">
              {formatDuration(video.durationMs)} · {dateFormat.format(new Date(generatedAt))}
            </span>
          </button>
          <button
            className="icon-button"
            type="button"
            aria-label={`Delete guide for ${video.title}`}
            onClick={() => onRemove(video.videoId)}
          >
            <Icon name="trash" />
          </button>
        </li>
      ))}
    </ul>
  );
}
