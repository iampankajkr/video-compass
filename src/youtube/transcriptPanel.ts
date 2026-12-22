import type { TranscriptSegment } from '../domain/transcript';

const SEGMENT_SELECTOR = 'transcript-segment-view-model, ytd-transcript-segment-renderer';
const TIMESTAMP_SELECTOR = '.ytwTranscriptSegmentViewModelTimestamp, .segment-timestamp';
const TEXT_SELECTOR = 'span[role="text"], .segment-text';
const PANEL_SELECTOR = 'ytd-engagement-panel-section-list-renderer';
const EXPANDED = 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED';
// Structural selectors keep this independent of the YouTube interface language.
const OPEN_BUTTON_SELECTOR = 'ytd-video-description-transcript-section-renderer button';
const WATCH_PAGE_SELECTOR = 'ytd-watch-flexy';
const CLOSE_BUTTON_SELECTOR = '#visibility-button button';

const POLL_MS = 250;
const BUTTON_TIMEOUT_MS = 15_000;
const SEGMENTS_TIMEOUT_MS = 15_000;
const PAGE_SETTLE_MS = 1_000;
const RECLICK_MS = 4_000;

export type TranscriptPanelFailure = 'VIDEO_CHANGED' | 'NOT_OFFERED' | 'NOT_LOADED';

export type TranscriptPanelResult =
  { ok: true; segments: TranscriptSegment[] } | { ok: false; reason: TranscriptPanelFailure };

export type TranscriptPanelEnvironment = {
  document: Document;
  videoId: string;
  isCurrentVideo: () => boolean;
  durationMs: () => number | null;
  sleep: (milliseconds: number) => Promise<void>;
};

export function parseTimestamp(value: string): number | null {
  const text = value.trim();
  if (!/^\d+(:\d{1,2}){1,2}$/.test(text)) return null;
  return text.split(':').reduce((total, part) => total * 60 + Number(part), 0) * 1_000;
}

export function parsePanelSegments(
  elements: readonly Element[],
  durationMs: number | null,
): TranscriptSegment[] {
  const rows = elements.flatMap((element) => {
    const startMs = parseTimestamp(element.querySelector(TIMESTAMP_SELECTOR)?.textContent ?? '');
    const text = (element.querySelector(TEXT_SELECTOR)?.textContent ?? '')
      .replace(/\s+/g, ' ')
      .trim();
    return startMs === null || !text ? [] : [{ startMs, text }];
  });

  return rows.map((row, ordinal) => {
    const nextStartMs = rows[ordinal + 1]?.startMs ?? durationMs ?? row.startMs;
    return {
      id: `${row.startMs}-${ordinal}`,
      startMs: row.startMs,
      durationMs: Math.max(0, nextStartMs - row.startMs),
      text: row.text,
    };
  });
}

/**
 * Opens YouTube's own transcript panel, reads its rows, and closes it again if it was closed.
 * After navigation the URL changes before the page does, and clicking in that gap opens the
 * previous video's transcript. So this waits for the page to show the requested video, and accepts
 * only rows created after it opened the panel.
 */
export async function readTranscriptPanel(
  env: TranscriptPanelEnvironment,
): Promise<TranscriptPanelResult> {
  const { document } = env;
  const allRows = () => [...document.querySelectorAll(SEGMENT_SELECTOR)];
  const expandedPanelOf = (row: Element) => {
    const panel = row.closest(PANEL_SELECTOR);
    return panel?.getAttribute('visibility') === EXPANDED ? panel : null;
  };

  const waitFor = async <T>(read: () => T | null, timeoutMs: number): Promise<T | null> => {
    for (let elapsed = 0; elapsed <= timeoutMs; elapsed += POLL_MS) {
      if (!env.isCurrentVideo()) return null;
      const value = read();
      if (value !== null) return value;
      await env.sleep(POLL_MS);
    }
    return null;
  };

  const pageShowsVideo = () =>
    document.querySelector(WATCH_PAGE_SELECTOR)?.getAttribute('video-id') === env.videoId;
  const wasAlreadyShown = pageShowsVideo();
  const pageReady = await waitFor(() => pageShowsVideo() || null, BUTTON_TIMEOUT_MS);
  if (!env.isCurrentVideo()) return { ok: false, reason: 'VIDEO_CHANGED' };
  if (!pageReady) return { ok: false, reason: 'NOT_LOADED' };
  if (!wasAlreadyShown) await env.sleep(PAGE_SETTLE_MS);

  const button = await waitFor(
    () => document.querySelector<HTMLElement>(OPEN_BUTTON_SELECTOR),
    BUTTON_TIMEOUT_MS,
  );
  if (!env.isCurrentVideo()) return { ok: false, reason: 'VIDEO_CHANGED' };
  if (!button) return { ok: false, reason: 'NOT_OFFERED' };

  const staleRows = new Set(allRows());
  const wasOpen = [...staleRows].some((row) => expandedPanelOf(row) !== null);
  button.click();

  let previousCount = 0;
  let polls = 0;
  const rows = await waitFor(() => {
    const fresh = allRows().filter((row) => !staleRows.has(row) && expandedPanelOf(row) !== null);
    const settled = fresh.length > 0 && fresh.length === previousCount;
    previousCount = fresh.length;
    polls += 1;
    // YouTube can drop the first click while it is still rendering.
    if (fresh.length === 0 && polls * POLL_MS === RECLICK_MS) {
      document.querySelector<HTMLElement>(OPEN_BUTTON_SELECTOR)?.click();
    }
    return settled ? fresh : null;
  }, SEGMENTS_TIMEOUT_MS);

  const durationMs = env.durationMs();
  const segments = rows ? parsePanelSegments(rows, durationMs) : [];
  if (!wasOpen && rows?.[0]) {
    expandedPanelOf(rows[0])?.querySelector<HTMLElement>(CLOSE_BUTTON_SELECTOR)?.click();
  }

  if (!env.isCurrentVideo()) return { ok: false, reason: 'VIDEO_CHANGED' };
  return segments.length > 0 ? { ok: true, segments } : { ok: false, reason: 'NOT_LOADED' };
}
