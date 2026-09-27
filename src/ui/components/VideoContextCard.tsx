import type { VideoContext } from '../../domain/video';
import { formatTime } from '../utils/formatTime';

export function VideoContextCard({
  context,
  disabled = false,
  onTrackChange,
}: {
  context: VideoContext;
  disabled?: boolean;
  onTrackChange(trackId: string): void;
}) {
  const selected = context.tracks.find((track) => track.id === context.selectedTrackId);
  return (
    <section className="video-card" aria-labelledby="video-title">
      <div>
        <p className="eyebrow">Now learning</p>
        <h2 id="video-title">{context.video.title}</h2>
        <p className="video-meta">{formatTime(context.video.durationMs)}</p>
      </div>
      <label>
        <span>Captions</span>
        <select
          value={context.selectedTrackId}
          disabled={disabled}
          onChange={(event) => onTrackChange(event.target.value)}
        >
          {context.tracks.map((track) => (
            <option key={track.id} value={track.id}>
              {track.languageName} · {track.kind === 'automatic' ? 'Auto-generated' : 'Manual'}
            </option>
          ))}
        </select>
      </label>
      {selected ? (
        <span className={`badge ${selected.kind}`}>
          {selected.kind === 'automatic' ? 'Automatic captions' : 'Manual captions'}
        </span>
      ) : null}
    </section>
  );
}
