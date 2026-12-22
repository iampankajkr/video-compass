import { chromium, expect, test, type BrowserContext, type Page } from '@playwright/test';
import path from 'node:path';

const extensionPath = path.resolve('.output/chrome-mv3-testing');
const PLAYLIST = 'PLZHQObOWTQDNU6R1_67000Dx_ZCJB-3pi';

type Track = { id: string; languageCode: string };
type Context = { tracks: Track[]; selectedTrackId: string; video: { durationMs: number } };
type PanelEvent = {
  type: string;
  trackId?: string;
  error?: unknown;
  segments?: { startMs: number; text: string }[];
};
type ExtensionApi = {
  runtime: {
    sendMessage(message: unknown): Promise<{ ok: boolean; data?: Context; error?: unknown }>;
    onMessage: { addListener(listener: (message: PanelEvent) => void): void };
  };
  storage: Record<'local' | 'session', { set(items: Record<string, unknown>): Promise<void> }>;
};

let context: BrowserContext;
let panel: Page;
let youtube: Page;

test.beforeAll(async () => {
  context = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    args: [
      `--disable-extensions-except=${extensionPath}`,
      `--load-extension=${extensionPath}`,
      '--mute-audio',
    ],
  });
  const worker = context.serviceWorkers()[0] ?? (await context.waitForEvent('serviceworker'));
  panel = await context.newPage();
  await panel.goto(`chrome-extension://${new URL(worker.url()).host}/sidepanel.html`);
  await panel.evaluate(async () => {
    const api = Reflect.get(globalThis, 'chrome') as ExtensionApi;
    await api.storage.local.set({
      videoCompassSettings: {
        connection: { provider: 'openai', model: 'synthetic', remember: false },
        captionLanguage: 'en',
      },
    });
    await api.storage.session.set({
      videoCompassSessionSecret: { provider: 'openai', apiKey: 'synthetic-test-key' },
    });
    const events: PanelEvent[] = [];
    Reflect.set(globalThis, 'liveEvents', events);
    api.runtime.onMessage.addListener((message) => void events.push(message));
  });
  youtube = await context.newPage();
});

test.afterAll(() => context?.close());

async function readContext(): Promise<Context> {
  await youtube.bringToFront();
  let data: Context | undefined;
  await expect(async () => {
    const response = await panel.evaluate(() =>
      (Reflect.get(globalThis, 'chrome') as ExtensionApi).runtime.sendMessage({
        type: 'GET_VIDEO_CONTEXT',
      }),
    );
    expect(response).toMatchObject({ ok: true });
    data = response.data;
  }).toPass({ timeout: 20_000 });
  return data!;
}

// The synthetic provider cannot summarize a real transcript, so only the transcript is asserted.
async function readTranscript(videoId: string, trackId: string) {
  const events = await panel.evaluate(
    async (command) => {
      const recorded = Reflect.get(globalThis, 'liveEvents') as PanelEvent[];
      recorded.length = 0;
      await (Reflect.get(globalThis, 'chrome') as ExtensionApi).runtime.sendMessage(command);
      return recorded;
    },
    { type: 'GENERATE_DIGEST', videoId, trackId, operationId: crypto.randomUUID() },
  );
  const ready = events.find((event) => event.type === 'TRANSCRIPT_READY');
  expect(ready, JSON.stringify(events)).toBeDefined();
  return { trackId: ready!.trackId, segments: ready!.segments! };
}

const expandedPanels = () =>
  youtube
    .locator('ytd-engagement-panel-section-list-renderer[visibility$="EXPANDED"]')
    .filter({ has: youtube.locator('transcript-segment-view-model') })
    .count();

for (const { videoId, minimum } of [
  { videoId: 'aircAruvnKk', minimum: 80 },
  { videoId: 'kCc8FmEb1nY', minimum: 500 },
  { videoId: 'dQw4w9WgXcQ', minimum: 10 },
]) {
  test(`reads the English transcript of ${videoId}`, async () => {
    await youtube.goto(`https://www.youtube.com/watch?v=${videoId}`);
    const { tracks, selectedTrackId, video } = await readContext();
    expect(tracks.find((track) => track.id === selectedTrackId)?.languageCode).toMatch(/^en/);

    const { segments } = await readTranscript(videoId, selectedTrackId);
    console.log(videoId, segments.length, segments[0]!.text.slice(0, 60));
    expect(segments.length).toBeGreaterThan(minimum);
    expect(segments.at(-1)!.startMs).toBeGreaterThan(video.durationMs * 0.7);
    expect(await expandedPanels()).toBe(0);
  });
}

test('reports the real language and never reuses the previous video', async () => {
  await youtube.goto(`https://www.youtube.com/watch?v=aircAruvnKk&list=${PLAYLIST}`);
  const first = await readContext();
  const french = first.tracks.find((track) => track.languageCode === 'fr')!;
  const before = await readTranscript('aircAruvnKk', french.id);
  const used = first.tracks.find((track) => track.id === before.trackId)!;
  console.log('requested fr, labelled', used.languageCode, before.segments[0]!.text.slice(0, 50));
  expect(used.languageCode).toMatch(/^en/);

  await youtube.locator('ytd-playlist-panel-renderer a[href*="IHZwWFHWa-w"]').first().click();
  await youtube.waitForURL(/IHZwWFHWa-w/);
  const second = await readContext();
  const after = await readTranscript('IHZwWFHWa-w', second.selectedTrackId);
  console.log('after switching', after.segments.length, after.segments[0]!.text.slice(0, 50));
  expect(after.segments[0]!.text).toContain('Last video I laid out');
});

test('notices a video opened from another YouTube page, and a tab switch', async () => {
  await youtube.goto('https://www.youtube.com/results?search_query=3blue1brown+neural+network');
  await panel.reload();
  await youtube.bringToFront();
  await expect(panel.getByRole('heading', { name: 'Open a YouTube video' })).toBeVisible();

  await youtube.locator('a#video-title[href*="/watch?v="]').first().click();
  await youtube.waitForURL(/watch\?v=/);
  await expect(panel.getByRole('button', { name: 'Create guide' })).toBeVisible({
    timeout: 15_000,
  });
  await panel.getByRole('tab', { name: 'Transcript' }).click();
  await expect(panel.getByRole('button', { name: /^Jump to/ }).first()).toBeVisible({
    timeout: 30_000,
  });

  const other = await context.newPage();
  await other.goto('about:blank');
  await expect(panel.getByRole('heading', { name: 'Open a YouTube video' })).toBeVisible();
  await other.close();
  await youtube.bringToFront();
  await expect(panel.getByRole('tab', { name: 'Transcript' })).toBeVisible();
});
