import { expect, test } from '@playwright/test';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { launchWithExtension, openPanel } from '../extension';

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

type ExtensionApi = {
  storage: Record<'local' | 'session', { set(items: Record<string, unknown>): Promise<void> }>;
};

test('installed extension generates a grounded guide and follows navigation', async () => {
  const context = await launchWithExtension();
  try {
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
    const panel = await openPanel(context);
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

    await panel.getByRole('tab', { name: 'Quiz' }).click();
    await panel.getByRole('button', { name: 'Start quiz' }).click();
    await panel.getByRole('button', { name: 'The speaker' }).click();
    await expect(panel.getByText('Not quite')).toBeVisible();
    await panel.getByRole('button', { name: /^Watch this part/ }).click();
    await expect
      .poll(() => youtube.locator('video').evaluate((video: HTMLVideoElement) => video.currentTime))
      .toBe(15);
    await panel.getByRole('button', { name: 'Next question' }).click();
    await panel.getByRole('button', { name: 'It connects relevant context' }).click();
    if (process.env.CAPTURE_ASSETS === '1') {
      await panel.setViewportSize({ width: 400, height: 760 });
      await panel.screenshot({ path: 'docs/assets/quiz.png' });
    }
    await panel.getByRole('button', { name: 'See your score' }).click();
    await expect(panel.getByRole('heading', { name: '1 of 2 correct' })).toBeVisible();

    if (process.env.CAPTURE_ASSETS === '1') {
      await panel.getByRole('tab', { name: 'Ask' }).click();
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

test('no text runs past the edge of the panel, at any width', async () => {
  const context = await launchWithExtension();
  try {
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
    const panel = await openPanel(context);
    await panel.evaluate(async () => {
      const { storage } = Reflect.get(globalThis, 'chrome') as ExtensionApi;
      const sentence =
        'The speaker explains at length how each part of the system fits together in practice. ';
      // Real captions and answers contain long lines, links and words that cannot be split nicely.
      const long = sentence.repeat(6) + 'https://example.com/' + 'a'.repeat(160);
      await storage.local.set({
        videoCompassSettings: {
          connection: { provider: 'openai', model: 'chosen-model', remember: false },
          captionLanguage: 'en',
        },
      });
      await storage.session.set({
        videoCompassSessionSecret: { provider: 'openai', apiKey: 'synthetic-test-key' },
        'videoCompassActivity:abc123DEF45': {
          chat: [1, 2].map((id) => ({
            id: `q${id}`,
            question: long,
            answer: {
              answer: long,
              citations: [0, 65_000, 9_000_000].map((startMs) => ({ startMs, text: long })),
            },
          })),
          quiz: {
            status: 'ready',
            quiz: {
              questions: [
                {
                  question: long,
                  options: [`${long}1`, `${long}2`, `${long}3`],
                  correct: 1,
                  explanation: long,
                  startMs: 9_000_000,
                },
              ],
            },
            answers: [0],
            position: 0,
          },
        },
      });
    });
    await youtube.bringToFront();
    await panel.reload();
    await panel.getByRole('button', { name: 'Create guide' }).click();
    await expect(panel.getByText(draft.summary)).toBeVisible();

    for (const width of [300, 360, 420, 760, 1280]) {
      await panel.setViewportSize({ width, height: 800 });
      for (const name of ['Guide', 'Ask', 'Quiz', 'Transcript']) {
        await panel.getByRole('tab', { name }).click();
        const outside = await panel.evaluate(() =>
          [...document.querySelectorAll('.panel *:not(.sr-only)')]
            .filter((element) => {
              const { left, right } = element.getBoundingClientRect();
              return left < -0.5 || right > document.documentElement.clientWidth + 0.5;
            })
            .map((element) => `${element.tagName}.${element.className}`),
        );
        expect(outside, `${name} at ${width}px`).toEqual([]);
      }
    }
  } finally {
    await context.close();
  }
});

test('a song opens as lyrics that follow the video, without an AI key', async () => {
  const context = await launchWithExtension();
  try {
    const fixture = await readFile(fixturePath, 'utf8');
    const row = (tStartMs: number, dDurationMs: number, utf8: string) => ({
      tStartMs,
      dDurationMs,
      segs: [{ utf8 }],
    });
    const lyrics = {
      events: [
        row(10_000, 8_000, '♪ We walked home along the river ♪ ♪ And counted every single light ♪'),
        row(18_000, 6_000, '♪ Until the morning came again ♪'),
        row(
          24_000,
          8_000,
          '♪ You told me that the city sleeps ♪ ♪ But only when the birds take flight ♪',
        ),
        row(32_000, 8_000, '♪ We left our names on frosted glass ♪ ♪ And watched them fade away ♪'),
        row(40_000, 20_000, '[Music]'),
        row(60_000, 8_000, '♪ The river keeps a little light ♪ ♪ For anyone who stays ♪'),
        row(68_000, 8_000, '♪ And you and I have all the time ♪ ♪ To talk about those days ♪'),
        row(76_000, 8_000, '♪ We walked home along the river ♪ ♪ And counted every single light ♪'),
        row(84_000, 6_000, `♪ ${'Averylongwordwithoutanyspaces'.repeat(6)} ♪`),
      ],
    };
    await context.route('https://www.youtube.com/watch?**', (route) =>
      route.fulfill({ status: 200, contentType: 'text/html', body: fixture }),
    );
    await context.route('https://www.youtube.com/api/timedtext?**', (route) =>
      route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(lyrics),
      }),
    );
    const youtube = await context.newPage();
    await youtube.goto('https://www.youtube.com/watch?v=SONG1234567');
    const panel = await openPanel(context);
    await youtube.bringToFront();
    await panel.reload();

    await expect(panel.getByRole('tab')).toHaveText(['Lyrics', 'Ask']);
    const current = panel.locator('.lyrics [aria-current]');
    const play = (seconds: number) =>
      youtube.locator('video').evaluate((video: HTMLVideoElement, time) => {
        video.currentTime = time;
      }, seconds);
    await play(3);
    await expect(current).toHaveAccessibleName('Music without words');
    await play(11);
    await expect(current).toHaveText('We walked home along the river');
    await play(17);
    await expect(current).toHaveText('And counted every single light');
    await play(50);
    await expect(current).toHaveAccessibleName('Music without words');
    await panel.getByRole('button', { name: 'Until the morning came again' }).click();
    await expect(current).toHaveText('Until the morning came again');

    if (process.env.CAPTURE_ASSETS === '1') {
      await play(29);
      await expect(current).toHaveText('But only when the birds take flight');
      await panel.setViewportSize({ width: 400, height: 760 });
      await panel.waitForTimeout(500);
      await panel.screenshot({ path: 'docs/assets/lyrics.png' });
    }

    for (const width of [300, 760]) {
      await panel.setViewportSize({ width, height: 800 });
      const widest = await panel.evaluate(() =>
        Math.max(
          ...[...document.querySelectorAll('.lyrics *')].map(
            (e) => e.getBoundingClientRect().right,
          ),
        ),
      );
      expect(widest, `lyrics at ${width}px`).toBeLessThanOrEqual(width);
    }
  } finally {
    await context.close();
  }
});
