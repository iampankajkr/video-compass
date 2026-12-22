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
const draft = { summary: 'A synthetic lesson explaining tokens, prediction, and attention.' };

test('installed extension generates a grounded guide and follows navigation', async () => {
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

    await expect(panel.getByRole('heading', { name: 'How language models learn' })).toBeVisible();

    // The transcript works before any guide exists.
    await panel.getByRole('tab', { name: 'Transcript' }).click();
    await panel.getByLabel('Search transcript').fill('attention');
    await expect(panel.getByRole('status')).toHaveText('1 match');

    await panel.getByRole('tab', { name: 'Guide' }).click();
    await panel.getByRole('button', { name: 'Create guide' }).click();
    await expect(panel.getByText(draft.summary)).toBeVisible();
    await panel.getByRole('button', { name: 'Jump to 1:05 — Attention' }).click();
    await expect
      .poll(() => youtube.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime))
      .toBe(65);
    await expect(panel.getByText('Now: Attention')).toBeVisible();

    await panel.getByRole('tab', { name: 'Ask' }).click();
    await panel.getByRole('button', { name: 'How does a model learn from text?' }).click();
    await expect(panel.getByText('It learns by predicting the next token.')).toBeVisible();
    await panel.getByRole('button', { name: 'Jump to 0:15' }).click();
    await expect
      .poll(() => youtube.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime))
      .toBe(15);

    if (process.env.CAPTURE_ASSETS === '1') {
      await panel.setViewportSize({ width: 400, height: 760 });
      await panel.screenshot({ path: 'docs/assets/ask.png' });
      await panel.getByRole('tab', { name: 'Guide' }).click();
      await panel.screenshot({ path: 'docs/assets/guide.png' });
      await panel.getByRole('tab', { name: 'Transcript' }).click();
      await expect(panel.getByText('They learn patterns')).toBeVisible();
      await panel.screenshot({ path: 'docs/assets/transcript.png' });
    }

    // A saved guide is there when the panel is opened again.
    await panel.reload();
    await expect(panel.getByText(draft.summary)).toBeVisible();

    await panel.getByRole('button', { name: 'Redo' }).click();
    await expect(panel.getByText('Writing your guide')).toBeVisible();
    await youtube.evaluate(() => {
      const switchVideo = Reflect.get(globalThis, 'switchSyntheticVideo') as () => void;
      switchVideo();
    });
    await expect(panel.getByRole('heading', { name: 'A second synthetic lesson' })).toBeVisible();
    await panel.waitForTimeout(200);
    await expect(panel.getByText(draft.summary)).not.toBeVisible();
  } finally {
    await context.close();
  }
});
