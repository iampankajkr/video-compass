import { useState } from 'react';
import type { PanelController } from './hooks/usePanelController';
import { AppHeader } from './components/AppHeader';
import { ErrorState } from './components/ErrorState';
import { OverviewView } from './components/OverviewView';
import { ProgressView } from './components/ProgressView';
import { ProviderSetup } from './components/ProviderSetup';
import { SettingsView } from './components/SettingsView';
import { TimelineView } from './components/TimelineView';
import { TranscriptView } from './components/TranscriptView';
import { VideoContextCard } from './components/VideoContextCard';

export function Panel({ controller }: { controller: PanelController }) {
  const [showSettings, setShowSettings] = useState(false);
  const [tab, setTab] = useState<'overview' | 'timeline' | 'transcript'>('overview');
  const { state } = controller;
  const connected = state.connection;

  return (
    <main className="app-shell">
      <AppHeader onSettings={() => setShowSettings((value) => !value)} />
      {showSettings ? (
        <SettingsView
          connected={connected}
          captionLanguage={state.captionLanguage}
          requestPermission={controller.requestPermission}
          connect={controller.connect}
          onConnected={() => void controller.refresh()}
          onLanguageChange={controller.setCaptionLanguage}
          onDisconnect={async () => {
            await controller.disconnect();
            setShowSettings(false);
          }}
          onClearCache={controller.clearCache}
        />
      ) : state.status === 'loadingContext' ? (
        <section className="skeleton" aria-label="Loading video context">
          <span />
          <span />
          <span />
        </section>
      ) : state.status === 'setup' ? (
        <ProviderSetup
          requestPermission={controller.requestPermission}
          connect={controller.connect}
          onConnected={() => void controller.refresh()}
        />
      ) : state.status === 'unsupported' ? (
        <section className="empty-state" aria-labelledby="empty-title">
          <div className="empty-illustration" aria-hidden="true">
            <span className="play-shape" />
            <span className="timeline-line" />
          </div>
          <p className="status-label">Waiting for a video</p>
          <h2 id="empty-title">{state.message}</h2>
          <p>Open a YouTube watch page with captions, then return here.</p>
        </section>
      ) : state.status === 'error' ? (
        <ErrorState
          error={state.error}
          onRetry={controller.generate}
          onSettings={() => setShowSettings(true)}
        />
      ) : (
        <>
          <VideoContextCard
            context={state.context}
            disabled={state.status === 'generating'}
            onTrackChange={controller.selectTrack}
          />
          {state.status === 'ready' ? (
            <section className="ready-card">
              <p>Turn these captions into a concise overview and a timestamped learning path.</p>
              <button className="primary-button" type="button" onClick={controller.generate}>
                Create learning guide
              </button>
            </section>
          ) : state.status === 'generating' ? (
            <ProgressView
              stage={state.stage}
              completed={state.completed}
              total={state.total}
              onCancel={controller.cancel}
            />
          ) : (
            <section className="results">
              <div className="result-toolbar">
                {state.cached ? (
                  <span className="badge cached">Saved result</span>
                ) : (
                  <span className="badge">Fresh guide</span>
                )}
                <button type="button" onClick={controller.generate}>
                  Regenerate
                </button>
              </div>
              <div className="tabs" role="tablist" aria-label="Learning guide">
                {(['overview', 'timeline', 'transcript'] as const).map((name) => (
                  <button
                    key={name}
                    type="button"
                    role="tab"
                    aria-selected={tab === name}
                    onClick={() => setTab(name)}
                  >
                    {name[0]!.toUpperCase() + name.slice(1)}
                  </button>
                ))}
              </div>
              {tab === 'overview' ? <OverviewView digest={state.digest} /> : null}
              {tab === 'timeline' ? (
                <TimelineView chapters={state.digest.chapters} onSeek={controller.seek} />
              ) : null}
              {tab === 'transcript' ? (
                <TranscriptView segments={state.segments} onSeek={controller.seek} />
              ) : null}
            </section>
          )}
        </>
      )}
    </main>
  );
}
