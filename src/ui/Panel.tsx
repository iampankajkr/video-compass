import { useMemo, useState, type KeyboardEvent } from 'react';
import type { PanelController } from './hooks/usePanelController';
import { usePlayback } from './hooks/usePlayback';
import type { Settings, VideoSession } from './state/panelReducer';
import { chapterSpans, currentChapter } from './utils/chapters';
import { describeError } from './utils/describeError';
import { formatDuration } from './utils/formatTime';
import { AskTab } from './components/AskTab';
import { ChapterRail } from './components/ChapterRail';
import { GuideTab } from './components/GuideTab';
import { Icon } from './components/Icon';
import { Library } from './components/Library';
import { SettingsView } from './components/SettingsView';
import { TranscriptTab } from './components/TranscriptTab';

const TABS = [
  ['guide', 'Guide'],
  ['ask', 'Ask'],
  ['transcript', 'Transcript'],
] as const;
type Tab = (typeof TABS)[number][0];
type Page = 'main' | 'library' | 'settings';

export function Panel({ controller }: { controller: PanelController }) {
  const [page, setPage] = useState<Page>('main');
  const { screen, session, settings, library } = controller;
  const openVideo = (videoId: string) => {
    controller.openVideo(videoId);
    setPage('main');
  };

  if (page !== 'main') {
    return (
      <main className="panel">
        <header className="page-head">
          <button
            className="icon-button"
            type="button"
            aria-label="Back"
            onClick={() => setPage('main')}
          >
            <Icon name="back" />
          </button>
          <h1>{page === 'library' ? 'Saved guides' : 'Settings'}</h1>
        </header>
        <div className="page-body">
          {page === 'library' ? (
            <Library
              guides={library}
              onOpen={openVideo}
              onRemove={(videoId) => void controller.removeGuide(videoId)}
            />
          ) : settings ? (
            <SettingsView
              settings={settings}
              guideCount={library.length}
              requestPermission={controller.requestPermission}
              connect={controller.connect}
              onConnected={() => setPage('main')}
              onPreferences={(preferences) => void controller.savePreferences(preferences)}
              onDisconnect={() => void controller.disconnect()}
              onClearGuides={() => void controller.removeGuide(null)}
            />
          ) : null}
        </div>
      </main>
    );
  }

  const tools = (
    <div className="tools">
      <button
        className="icon-button"
        type="button"
        aria-label="Saved guides"
        title="Saved guides"
        onClick={() => setPage('library')}
      >
        <Icon name="library" />
      </button>
      <button
        className="icon-button"
        type="button"
        aria-label="Settings"
        title="Settings"
        onClick={() => setPage('settings')}
      >
        <Icon name="settings" />
      </button>
    </div>
  );

  if (screen.kind === 'video' && session && settings) {
    return (
      <VideoScreen
        key={screen.videoId}
        controller={controller}
        session={session}
        settings={settings}
        tools={tools}
        onSettings={() => setPage('settings')}
      />
    );
  }

  if (screen.kind === 'empty') {
    const { title, help, action } = describeError(screen.error);
    return (
      <main className="panel">
        <header className="page-head end">{tools}</header>
        <div className="page-body">
          <section className="lead">
            <h1>{title}</h1>
            <p>{help}</p>
            {action === 'retry' ? (
              <button className="button" type="button" onClick={() => void controller.refresh()}>
                Try again
              </button>
            ) : (
              <button
                className="button primary"
                type="button"
                onClick={() => controller.openVideo(null)}
              >
                Go to YouTube
              </button>
            )}
          </section>
          {library.length > 0 ? (
            <section>
              <h2>Saved guides</h2>
              <Library
                guides={library.slice(0, 5)}
                onOpen={openVideo}
                onRemove={(videoId) => void controller.removeGuide(videoId)}
              />
            </section>
          ) : null}
        </div>
      </main>
    );
  }

  return (
    <main className="panel">
      <div className="page-body">
        <div className="skeleton" role="status" aria-label="Loading video">
          <span />
          <span />
          <span />
        </div>
      </div>
    </main>
  );
}

function VideoScreen({
  controller,
  session,
  settings,
  tools,
  onSettings,
}: {
  controller: PanelController;
  session: VideoSession;
  settings: Settings;
  tools: React.ReactNode;
  onSettings(): void;
}) {
  const [tab, setTab] = useState<Tab>('guide');
  const { context, digest, replacedTrackId } = session;
  const spans = useMemo(() => (digest ? chapterSpans(digest) : []), [digest]);
  const currentMs = usePlayback(
    controller.readPlayback,
    digest !== null || session.transcript.status === 'ready',
  );
  const current = currentChapter(spans, currentMs);
  const used = context.tracks.find(({ id }) => id === context.selectedTrackId);
  const replaced = context.tracks.find(({ id }) => id === replacedTrackId);

  const moveTab = (event: KeyboardEvent) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (!step) return;
    const index = TABS.findIndex(([id]) => id === tab);
    const next = TABS[(index + step + TABS.length) % TABS.length]![0];
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <main className="panel">
      <header className="video-head">
        <div className="video-top">
          <h1 title={context.video.title}>{context.video.title}</h1>
          {tools}
        </div>
        <div className="video-meta">
          <span>{formatDuration(context.video.durationMs)}</span>
          <select
            aria-label="Captions"
            value={context.selectedTrackId}
            disabled={session.work !== null}
            onChange={(event) => controller.selectTrack(event.target.value)}
          >
            {context.tracks.map((track) => (
              <option key={track.id} value={track.id}>
                {track.languageName.replace(/\s*\(auto-generated\)/i, '')}
                {track.kind === 'automatic' ? ' (automatic)' : ''} captions
              </option>
            ))}
          </select>
        </div>
        {digest ? (
          <ChapterRail
            spans={spans}
            current={current}
            currentMs={currentMs}
            durationMs={context.video.durationMs}
            onSeek={controller.seek}
          />
        ) : null}
        <div className="tabs" role="tablist" aria-label="Video tools" onKeyDown={moveTab}>
          {TABS.map(([id, label]) => (
            <button
              key={id}
              id={`tab-${id}`}
              type="button"
              role="tab"
              aria-selected={tab === id}
              aria-controls="tab-panel"
              tabIndex={tab === id ? 0 : -1}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </header>
      <div className="tab-panel" id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {used && replaced ? (
          <p className="track-notice" role="status">
            YouTube only shares the {used.languageName} transcript for this video, so it is used
            instead of {replaced.languageName}.
          </p>
        ) : null}
        {tab === 'guide' ? (
          <GuideTab
            session={session}
            settings={settings}
            spans={spans}
            current={current}
            onGenerate={(force) => void controller.generate(force)}
            onCancel={controller.cancel}
            onSeek={controller.seek}
            onSettings={onSettings}
            onTranscript={() => setTab('transcript')}
            onGuideLanguage={(guideLanguage) => void controller.savePreferences({ guideLanguage })}
          />
        ) : tab === 'ask' ? (
          <AskTab
            session={session}
            settings={settings}
            onAsk={(question) => void controller.ask(question)}
            onSeek={controller.seek}
            onSettings={onSettings}
          />
        ) : (
          <TranscriptTab
            transcript={session.transcript}
            currentMs={currentMs}
            onLoad={() => void controller.loadTranscript()}
            onSeek={controller.seek}
            onSettings={onSettings}
          />
        )}
      </div>
    </main>
  );
}
