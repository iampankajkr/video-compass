import { useEffect, useMemo, useRef, useState } from 'react';
import { hasSpeech } from '../../transcript/hasSpeech';
import type { TranscriptState } from '../state/panelReducer';
import { toVerses, type Verse } from '../utils/lyrics';
import { Notice } from './Notice';

export function LyricsTab({
  transcript,
  currentMs,
  isAutomatic,
  onLoad,
  onSeek,
  onSettings,
  onGuide,
}: {
  transcript: TranscriptState;
  currentMs: number | null;
  isAutomatic: boolean;
  onLoad(): void;
  onSeek(ms: number): void;
  onSettings(): void;
  onGuide(): void;
}) {
  useEffect(() => {
    if (transcript.status === 'idle') onLoad();
  }, [onLoad, transcript.status]);
  const segments = transcript.status === 'ready' ? transcript.segments : null;
  const verses = useMemo(
    () => (segments && hasSpeech(segments) ? toVerses(segments) : []),
    [segments],
  );

  if (transcript.status === 'failed') {
    return <Notice error={transcript.error} onRetry={onLoad} onSettings={onSettings} />;
  }
  if (transcript.status !== 'ready') {
    return (
      <div className="skeleton" role="status" aria-label="Loading lyrics">
        <span />
        <span />
        <span />
        <span />
      </div>
    );
  }
  if (verses.length === 0) {
    return (
      <section className="lead">
        <h2>No lyrics for this song</h2>
        <p>Lyrics come from YouTube’s captions, and here they only mark the music.</p>
      </section>
    );
  }
  return (
    <section className="lyrics">
      <Verses verses={verses} currentMs={currentMs} onSeek={onSeek} />
      <p className="hint">
        {isAutomatic
          ? 'YouTube wrote these captions automatically, so some words may be wrong. '
          : ''}
        Not a song?{' '}
        <button className="link" type="button" onClick={onGuide}>
          Show the guide instead
        </button>
      </p>
    </section>
  );
}

function Verses({
  verses,
  currentMs,
  onSeek,
}: {
  verses: Verse[];
  currentMs: number | null;
  onSeek(ms: number): void;
}) {
  const [following, setFollowing] = useState(true);
  const currentLine = useRef<HTMLButtonElement>(null);
  const verse = currentMs === null ? undefined : verses.findLast((v) => v.startMs <= currentMs);
  const line = verse?.isWhole
    ? verse.lines[0]
    : verse?.lines.findLast(({ startMs }) => startMs <= currentMs!);

  useEffect(() => {
    if (following) currentLine.current?.scrollIntoView?.({ block: 'center' });
  }, [following, line]);

  return (
    <>
      <ol onWheel={() => setFollowing(false)} onTouchMove={() => setFollowing(false)}>
        {verses.map((item, position) => (
          <li key={position} className={item === verse ? 'current' : ''}>
            {item.lines.map((lyric, index) => (
              <button
                key={index}
                ref={lyric === line ? currentLine : undefined}
                type="button"
                aria-current={
                  lyric === line || (item === verse && item.isWhole) ? 'true' : undefined
                }
                aria-label={item.isInstrumental ? 'Music without words' : undefined}
                onClick={() => {
                  onSeek(lyric.startMs);
                  setFollowing(true);
                }}
              >
                {lyric.text}
              </button>
            ))}
          </li>
        ))}
      </ol>
      {!following && line ? (
        <button className="button primary follow" type="button" onClick={() => setFollowing(true)}>
          Follow the song
        </button>
      ) : null}
    </>
  );
}
