import { afterEach, describe, expect, it, vi } from 'vitest';
import { parsePanelSegments, parseTimestamp, readTranscriptPanel } from './transcriptPanel';

const row = (time: string, text: string) =>
  `<transcript-segment-view-model><div class="ytwTranscriptSegmentViewModelTimestamp">${time}</div><div class="ytwTranscriptSegmentViewModelTimestampA11yLabel">spoken time</div><span role="text">${text}</span></transcript-segment-view-model>`;
const EXPANDED = 'ENGAGEMENT_PANEL_VISIBILITY_EXPANDED';
const HIDDEN = 'ENGAGEMENT_PANEL_VISIBILITY_HIDDEN';

function setup({ open = false, stale = '', fresh = row('0:04', 'New') + row('0:09', 'Lines') }) {
  document.body.innerHTML = `
    <ytd-watch-flexy video-id="abc123DEF45"></ytd-watch-flexy>
    <ytd-video-description-transcript-section-renderer><button>x</button></ytd-video-description-transcript-section-renderer>
    <ytd-engagement-panel-section-list-renderer visibility="${open ? EXPANDED : HIDDEN}">
      <div id="visibility-button"><button>x</button></div><div id="rows">${stale}</div>
    </ytd-engagement-panel-section-list-renderer>`;
  const panel = document.querySelector('ytd-engagement-panel-section-list-renderer')!;
  const close = vi.fn(() => panel.setAttribute('visibility', HIDDEN));
  panel.querySelector('button')!.addEventListener('click', close);
  document
    .querySelector('ytd-video-description-transcript-section-renderer button')!
    .addEventListener('click', () => {
      panel.setAttribute('visibility', EXPANDED);
      if (fresh) document.querySelector('#rows')!.innerHTML = fresh;
    });
  return { close };
}
const env = (overrides = {}) => ({
  document,
  videoId: 'abc123DEF45',
  isCurrentVideo: () => true,
  durationMs: () => 20_000,
  sleep: () => Promise.resolve(),
  ...overrides,
});

afterEach(() => document.body.replaceChildren());

describe('transcript panel', () => {
  it('parses minute and hour timestamps only', () => {
    expect(parseTimestamp('0:04')).toBe(4_000);
    expect(parseTimestamp('1:56:13')).toBe(6_973_000);
    expect(parseTimestamp('4 seconds')).toBeNull();
  });

  it('reads the older YouTube row markup', () => {
    document.body.innerHTML =
      '<ytd-transcript-segment-renderer><div class="segment-timestamp"> 0:04 </div><yt-formatted-string class="segment-text">Older  row</yt-formatted-string></ytd-transcript-segment-renderer>';
    expect(parsePanelSegments([...document.body.children], 10_000)).toEqual([
      { id: '4000-0', startMs: 4_000, durationMs: 6_000, text: 'Older row' },
    ]);
  });

  it('opens the panel, reads it, and closes it again', async () => {
    const { close } = setup({});
    await expect(readTranscriptPanel(env())).resolves.toEqual({
      ok: true,
      segments: [
        { id: '4000-0', startMs: 4_000, durationMs: 5_000, text: 'New' },
        { id: '9000-1', startMs: 9_000, durationMs: 11_000, text: 'Lines' },
      ],
    });
    expect(close).toHaveBeenCalledOnce();
  });

  it('leaves a panel open that the viewer had open', async () => {
    const { close } = setup({ open: true, stale: row('0:01', 'New') });
    await expect(readTranscriptPanel(env())).resolves.toMatchObject({ ok: true });
    expect(close).not.toHaveBeenCalled();
  });

  it('never returns rows left over from the previous video', async () => {
    setup({ stale: row('0:01', 'Previous video'), fresh: '' });
    await expect(readTranscriptPanel(env())).resolves.toEqual({ ok: false, reason: 'NOT_LOADED' });
  });

  it('waits for the page to catch up with the URL before opening the panel', async () => {
    setup({});
    const page = document.querySelector('ytd-watch-flexy')!;
    page.setAttribute('video-id', 'ZYX987abc01');
    const clicksWhileStale = vi.fn();
    document
      .querySelector('ytd-video-description-transcript-section-renderer button')!
      .addEventListener('click', () => {
        if (page.getAttribute('video-id') !== 'abc123DEF45') clicksWhileStale();
      });
    let polls = 0;
    const sleep = () => {
      if (++polls === 3) page.setAttribute('video-id', 'abc123DEF45');
      return Promise.resolve();
    };
    await expect(readTranscriptPanel(env({ sleep }))).resolves.toMatchObject({ ok: true });
    expect(clicksWhileStale).not.toHaveBeenCalled();
  });

  it('clicks again when YouTube drops the first click', async () => {
    setup({ fresh: '' });
    let clicks = 0;
    document
      .querySelector('ytd-video-description-transcript-section-renderer button')!
      .addEventListener('click', () => {
        if (++clicks === 2) document.querySelector('#rows')!.innerHTML = row('0:02', 'Late');
      });
    await expect(readTranscriptPanel(env())).resolves.toMatchObject({
      ok: true,
      segments: [{ text: 'Late' }],
    });
  });

  it('reports a missing transcript and a changed video', async () => {
    document.body.innerHTML = '<ytd-watch-flexy video-id="abc123DEF45"></ytd-watch-flexy>';
    await expect(readTranscriptPanel(env())).resolves.toEqual({ ok: false, reason: 'NOT_OFFERED' });
    setup({});
    await expect(readTranscriptPanel(env({ isCurrentVideo: () => false }))).resolves.toEqual({
      ok: false,
      reason: 'VIDEO_CHANGED',
    });
  });
});
