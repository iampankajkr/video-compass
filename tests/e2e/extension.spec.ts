import { expect, test, chromium } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';

const extensionPath = path.resolve('.output/chrome-mv3-testing');
const fixturePath = path.resolve('tests/e2e/fixture-site/index.html');
const captionPayload = {
  events: [
    {
      tStartMs: 0,
      dDurationMs: 12_000,
      segs: [{ utf8: 'Language models split text into tokens.' }],
    },
    {
      tStartMs: 15_000,
      dDurationMs: 12_000,
      segs: [{ utf8: 'They learn patterns by predicting the next token.' }],
    },
    {
      tStartMs: 65_000,
      dDurationMs: 12_000,
      segs: [{ utf8: 'Attention connects relevant context.' }],
    },
  ],
};
const draft = {
  summary: 'A synthetic lesson explaining tokens, prediction, and attention.',
  keyIdeas: ['Text becomes tokens', 'Models predict likely continuations'],
  intendedAudience: 'People beginning to learn about language models',
  learningOutcomes: ['Explain next-token prediction'],
  chapters: [
    {
      title: 'Tokens and prediction',
      startSegmentId: '0-0',
      endSegmentId: '15000-1',
      summary: 'The lesson introduces tokens and next-token prediction.',
      learningOutcome: 'Describe how token prediction trains a model.',
    },
    {
      title: 'Attention',
      startSegmentId: '65000-2',
      endSegmentId: '65000-2',
      summary: 'Attention connects useful context.',
      learningOutcome: 'State why attention matters.',
    },
  ],
};

test('installed extension generates a grounded guide and rejects stale navigation', async () => {
  const context = await chromium.launchPersistentContext('', {
    headless: true,
    channel: 'chromium',
    args: [`--disable-extensions-except=${extensionPath}`, `--load-extension=${extensionPath}`],
  });
  try {
    let worker = context.serviceWorkers()[0];
    worker ??= await context.waitForEvent('serviceworker');
    const extensionId = new URL(worker.url()).host;
    const fixture = await readFile(fixturePath, 'utf8');

    await context.route('https://www.youtube.com/watch?**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: fixture }),
    );
    await context.route('https://www.youtube.com/api/timedtext?**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(captionPayload),
      }),
    );
    const youtube = await context.newPage();
    await youtube.goto('https://www.youtube.com/watch?v=abc123DEF45');
    const panel = await context.newPage();
    await panel.goto(`chrome-extension://${extensionId}/sidepanel.html`);
    await panel.evaluate(async () => {
      const extensionApi = Reflect.get(globalThis, 'chrome') as {
        storage: {
          local: { set(items: Record<string, unknown>): Promise<void> };
          session: { set(items: Record<string, unknown>): Promise<void> };
        };
      };
      await extensionApi.storage.local.set({
        videoCompassSettings: {
          connection: { provider: 'openai', model: 'chosen-model', remember: false },
          captionLanguage: 'en',
        },
      });
      await extensionApi.storage.session.set({
        videoCompassSessionSecret: { provider: 'openai', apiKey: 'synthetic-test-key' },
      });
    });
    const settingsResponse = await panel.evaluate(async () => {
      const extensionApi = Reflect.get(globalThis, 'chrome') as {
        runtime: { sendMessage(message: unknown): Promise<unknown> };
      };
      return extensionApi.runtime.sendMessage({ type: 'GET_SETTINGS' });
    });
    expect(settingsResponse).toMatchObject({
      ok: true,
      data: { connection: { provider: 'openai', model: 'chosen-model' } },
    });
    await youtube.bringToFront();
    await panel.reload();

    await expect(panel.getByText('How language models learn')).toBeVisible();
    await panel.getByRole('button', { name: 'Create learning guide' }).click();
    await expect(panel.getByText(draft.summary)).toBeVisible();
    await panel.getByRole('tab', { name: 'Timeline' }).click();
    await panel.getByRole('button', { name: 'Jump to 1:05 — Attention' }).click();
    await expect
      .poll(() => youtube.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime))
      .toBe(65);
    await panel.getByRole('tab', { name: 'Transcript' }).click();
    await panel.getByLabel('Search transcript').fill('attention');
    await expect(panel.getByText('Attention connects relevant context.')).toBeVisible();

    if (process.env.CAPTURE_ASSETS === '1') {
      await panel.setViewportSize({ width: 420, height: 820 });
      await panel.getByRole('tab', { name: 'Overview' }).click();
      await panel.evaluate(() => window.scrollTo(0, 0));
      await panel.screenshot({ path: 'docs/assets/overview.png' });
      await panel.getByRole('tab', { name: 'Timeline' }).click();
      await panel.evaluate(() => window.scrollTo(0, 0));
      await panel.screenshot({ path: 'docs/assets/timeline.png' });
      await panel.getByRole('button', { name: 'Open settings' }).click();
      await panel.evaluate(() => window.scrollTo(0, 0));
      await panel.screenshot({ path: 'docs/assets/settings.png' });
      await panel.getByRole('button', { name: 'Open settings' }).click();
    }

    await panel.evaluate(async () => {
      const extensionApi = Reflect.get(globalThis, 'chrome') as {
        runtime: { sendMessage(message: unknown): Promise<unknown> };
      };
      await extensionApi.runtime.sendMessage({ type: 'CLEAR_CACHE' });
    });
    await panel.getByRole('button', { name: 'Regenerate' }).click();
    await expect(panel.getByText('Finding the useful parts')).toBeVisible();
    await youtube.evaluate(() => {
      const switchVideo = Reflect.get(globalThis, 'switchSyntheticVideo') as () => void;
      switchVideo();
    });
    await expect(panel.getByText('A second synthetic lesson')).toBeVisible();
    await panel.waitForTimeout(200);
    await expect(panel.getByText(draft.summary)).not.toBeVisible();
  } finally {
    await context.close();
  }
});
