export function AppHeader({ onSettings }: { onSettings(): void }) {
  return (
    <header className="app-header">
      <div className="brand-mark" aria-hidden="true">
        <span />
      </div>
      <div className="brand-copy">
        <p className="eyebrow">Learning companion</p>
        <h1>Video Compass</h1>
      </div>
      <button className="icon-button" type="button" onClick={onSettings} aria-label="Open settings">
        ⚙
      </button>
    </header>
  );
}
