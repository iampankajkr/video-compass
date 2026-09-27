import { ProviderSetup } from '../../src/ui/components/ProviderSetup';
import { useSettings } from '../../src/ui/hooks/useSettings';

export function App() {
  const { settings, loading, refresh, requestPermission, connect } = useSettings();

  return (
    <main className="app-shell">
      <header className="app-header">
        <div className="brand-mark" aria-hidden="true">
          <span />
        </div>
        <div>
          <p className="eyebrow">Learning companion</p>
          <h1>Video Compass</h1>
        </div>
      </header>

      {loading ? <p className="loading-label">Loading Video Compass…</p> : null}
      {!loading && !settings.connection ? (
        <ProviderSetup
          requestPermission={requestPermission}
          connect={connect}
          onConnected={() => void refresh()}
        />
      ) : null}
      {!loading && settings.connection ? (
        <section className="empty-state" aria-labelledby="empty-title">
          <div className="empty-illustration" aria-hidden="true">
            <span className="play-shape" />
            <span className="timeline-line" />
          </div>
          <p className="status-label">Waiting for a video</p>
          <h2 id="empty-title">Open a YouTube video to begin</h2>
          <p>
            Video Compass turns available captions into a focused overview and a clickable learning
            timeline.
          </p>
        </section>
      ) : null}
    </main>
  );
}
