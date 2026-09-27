export function PrivacyNotice() {
  return (
    <aside className="privacy-note" aria-labelledby="privacy-title">
      <h3 id="privacy-title">What leaves your browser</h3>
      <p>
        When you generate a guide, the selected video&apos;s caption text is sent directly to your
        chosen AI provider using your API key. Video Compass has no developer server and does not
        receive your key or transcript.
      </p>
    </aside>
  );
}
