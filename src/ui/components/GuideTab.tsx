import { useState } from 'react';
import type { Settings, VideoSession } from '../state/panelReducer';
import { essentialMs, type ChapterSpan } from '../utils/chapters';
import { guideFileName, guideToMarkdown } from '../utils/exportGuide';
import { formatDuration, formatTime } from '../utils/formatTime';
import { LANGUAGES, withCurrent } from '../utils/languages';
import { CopyButton } from './CopyButton';
import { Elapsed } from './Elapsed';
import { Icon } from './Icon';
import { Notice } from './Notice';

const LANGUAGE_NAMES = LANGUAGES.map(([, name]) => [name, name] as const);

const STAGES = [
  ['captions', 'Reading the captions'],
  ['analyzing', 'Writing your guide'],
  ['validating', 'Matching chapters to timestamps'],
] as const;

export type GuideTabProps = {
  session: VideoSession;
  settings: Settings;
  spans: ChapterSpan[];
  current: ChapterSpan | null;
  onGenerate(force?: boolean): void;
  onCancel(): void;
  onSeek(ms: number): void;
  onSettings(): void;
  onTranscript(): void;
  onGuideLanguage(language: string): void;
};

export function GuideTab(props: GuideTabProps) {
  const { session, settings, onGenerate, onCancel, onSettings } = props;
  if (session.work) return <Working work={session.work} onCancel={onCancel} />;
  return (
    <>
      {session.guideError ? (
        <Notice
          error={session.guideError}
          onRetry={() => onGenerate(session.digest !== null)}
          onSettings={onSettings}
        />
      ) : null}
      {session.digest ? (
        <Guide {...props} digest={session.digest} />
      ) : settings.connection && settings.hasKey ? (
        // The error already offers the next step, so the introduction would only repeat it.
        session.guideError ? null : (
          <Start {...props} />
        )
      ) : (
        <Connect {...props} />
      )}
    </>
  );
}

function Connect({ settings, onSettings, onTranscript }: GuideTabProps) {
  return (
    <section className="lead">
      <h2>{settings.connection ? 'Connect your AI key again' : 'See what is in this video'}</h2>
      <p>
        {settings.connection
          ? 'You chose to keep it only until Chrome closed.'
          : 'Add an AI key to get a summary, chapters and answers. Google offers a free one.'}
      </p>
      <button className="button primary" type="button" onClick={onSettings}>
        {settings.connection ? 'Connect again' : 'Add an AI key'}
      </button>
      <p className="hint">
        No key?{' '}
        <button className="link" type="button" onClick={onTranscript}>
          Search the transcript
        </button>{' '}
        without one.
      </p>
    </section>
  );
}

function Start({ session, settings, onGenerate, onGuideLanguage }: GuideTabProps) {
  return (
    <section className="lead">
      <h2>See what is in this video before you watch all of it</h2>
      <p>
        You get a summary, the chapters worth your time, and one-click jumps to each part of these{' '}
        {formatDuration(session.context.video.durationMs)}.
      </p>
      <button className="button primary" type="button" onClick={() => onGenerate()}>
        Create guide
      </button>
      <label className="inline-field">
        <span>Write it in</span>
        <select
          value={settings.guideLanguage}
          onChange={(event) => onGuideLanguage(event.target.value)}
        >
          {withCurrent(LANGUAGE_NAMES, settings.guideLanguage).map(([value, name]) => (
            <option key={value} value={value}>
              {name}
            </option>
          ))}
        </select>
      </label>
    </section>
  );
}

function Working({
  work,
  onCancel,
}: {
  work: NonNullable<VideoSession['work']>;
  onCancel(): void;
}) {
  const active = Math.max(
    0,
    STAGES.findIndex(([stage]) => stage === work.stage),
  );
  return (
    <section className="working" aria-live="polite">
      <ol>
        {STAGES.map(([stage, label], index) => (
          <li
            key={stage}
            className={index < active ? 'done' : index === active ? 'active' : ''}
            aria-current={index === active ? 'step' : undefined}
          >
            <span className="step-mark">{index < active ? <Icon name="check" /> : null}</span>
            {label}
            {index === active ? <Elapsed key={stage} /> : null}
            {index === active && work.total > 1 ? (
              <span className="step-count">
                {work.completed} of {work.total}
              </span>
            ) : null}
          </li>
        ))}
      </ol>
      <div className="skeleton" aria-hidden="true">
        <span />
        <span />
        <span />
      </div>
      <button className="button" type="button" onClick={onCancel}>
        Cancel
      </button>
    </section>
  );
}

function Guide({
  digest,
  spans,
  current,
  onSeek,
  onGenerate,
}: GuideTabProps & { digest: NonNullable<VideoSession['digest']> }) {
  const [essentialsOnly, setEssentialsOnly] = useState(false);
  const essentials = spans.filter((span) => span.essential);
  // Marking everything or nothing as essential tells the viewer nothing.
  const canSkip = essentials.length > 0 && essentials.length < spans.length;
  const shown = canSkip && essentialsOnly ? essentials : spans;

  const download = () => {
    const url = URL.createObjectURL(
      new Blob([guideToMarkdown(digest)], { type: 'text/markdown;charset=utf-8' }),
    );
    const link = document.createElement('a');
    link.href = url;
    link.download = guideFileName(digest.video.title);
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <article className="guide">
      <p className="summary">{digest.summary}</p>
      <div className="actions">
        <CopyButton label="Copy notes" text={() => guideToMarkdown(digest)} />
        <button className="button quiet" type="button" onClick={download}>
          <Icon name="download" />
          Download
        </button>
        <button className="button quiet" type="button" onClick={() => onGenerate(true)}>
          <Icon name="redo" />
          Redo
        </button>
      </div>

      <section aria-labelledby="chapters-title">
        <div className="section-head">
          <h2 id="chapters-title">{digest.kind === 'song' ? 'Sections' : 'Chapters'}</h2>
          {canSkip ? (
            <label className="switch">
              <input
                type="checkbox"
                role="switch"
                checked={essentialsOnly}
                onChange={(event) => setEssentialsOnly(event.target.checked)}
              />
              <span>Essentials only</span>
            </label>
          ) : null}
        </div>
        {canSkip ? (
          <p className="essentials-note">
            Short on time? The {essentials.length} essential{' '}
            {essentials.length === 1 ? 'chapter takes' : 'chapters take'}{' '}
            <strong>{formatDuration(essentialMs(spans))}</strong> of{' '}
            {formatDuration(digest.video.durationMs)}.
          </p>
        ) : null}
        <ol className="chapters">
          {shown.map((span) => (
            <li
              key={span.index}
              className={span.index === current?.index ? 'current' : ''}
              aria-current={span.index === current?.index ? 'true' : undefined}
            >
              <button
                type="button"
                onClick={() => onSeek(span.startMs)}
                aria-label={`Jump to ${formatTime(span.startMs)} — ${span.title}`}
              >
                <span className="time">{formatTime(span.startMs)}</span>
                <span className="chapter-title">
                  {span.title}{' '}
                  {canSkip && span.essential ? <span className="tag">Essential</span> : null}
                </span>
              </button>
              <p>{span.summary}</p>
            </li>
          ))}
        </ol>
      </section>

      <section>
        <h2>
          {digest.kind === 'lesson'
            ? 'Key ideas'
            : digest.kind === 'song'
              ? 'Themes'
              : 'Highlights'}
        </h2>
        <ul className="ideas">
          {digest.keyIdeas.map((idea) => (
            <li key={idea}>{idea}</li>
          ))}
        </ul>
      </section>
      {digest.kind === 'lesson' ? (
        <section>
          <h2>Who it is for</h2>
          <p>{digest.intendedAudience}</p>
        </section>
      ) : null}
      <p className="hint">Written by {digest.model} from the captions. Check anything important.</p>
    </article>
  );
}
