import { beforeEach, describe, expect, it } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createDigestCache, type DigestCacheIdentity } from './digestCache';

const identity: DigestCacheIdentity = {
  videoId: 'abc123DEF45',
  trackLanguage: 'en',
  trackKind: 'manual',
  transcriptHash: 'a'.repeat(64),
  provider: 'openai',
  model: 'chosen-model',
  promptVersion: 'v1',
};

const digest = {
  video: {
    videoId: 'abc123DEF45',
    title: 'Understanding LLMs',
    url: 'https://www.youtube.com/watch?v=abc123DEF45',
    durationMs: 10_000,
  },
  transcriptLanguage: 'en',
  generatedAt: '2026-09-28T00:00:00.000Z',
  provider: 'openai' as const,
  model: 'chosen-model',
  summary: 'Summary',
  keyIdeas: ['Idea'],
  intendedAudience: 'Beginners',
  learningOutcomes: ['Learn'],
  chapters: [
    {
      title: 'Start',
      startMs: 0,
      endMs: 9_000,
      summary: 'Chapter',
      learningOutcome: 'Learn',
      sourceSegmentIds: ['s1'],
      essential: false,
    },
  ],
  suggestedQuestions: [],
};

beforeEach(() => fakeBrowser.reset());

describe('digest cache', () => {
  it('round-trips only an exact identity and ignores corrupt values', async () => {
    const cache = createDigestCache(fakeBrowser.storage.local);
    await cache.put(identity, digest);
    await expect(cache.get(identity)).resolves.toEqual(digest);
    await expect(cache.get({ ...identity, model: 'other' })).resolves.toBeNull();

    await fakeBrowser.storage.local.set({ videoCompassDigestCache: { broken: true } });
    await expect(cache.get(identity)).resolves.toBeNull();
  });

  it('lists the newest guide per video and reads guides from earlier versions', async () => {
    const cache = createDigestCache(fakeBrowser.storage.local);
    const older: Partial<typeof digest> = { ...digest };
    delete older.suggestedQuestions;
    const entry = (videoId: string, cachedAt: string, summary: string) => ({
      identity: { ...identity, videoId },
      digest: { ...older, summary, video: { ...digest.video, videoId } },
      cachedAt,
    });
    await fakeBrowser.storage.local.set({
      videoCompassDigestCache: {
        a: entry('abc123DEF45', '2026-01-01T00:00:00.000Z', 'Old'),
        b: entry('abc123DEF45', '2026-01-03T00:00:00.000Z', 'New'),
        c: entry('xyz987LMN01', '2026-01-02T00:00:00.000Z', 'Other'),
      },
    });
    expect((await cache.list()).map(({ summary }) => summary)).toEqual(['New', 'Other']);
  });

  it('clears one video or the complete cache', async () => {
    const cache = createDigestCache(fakeBrowser.storage.local);
    await cache.put(identity, digest);
    await cache.put(
      { ...identity, videoId: 'xyz987LMN01' },
      {
        ...digest,
        video: { ...digest.video, videoId: 'xyz987LMN01' },
      },
    );
    await cache.clearVideo(identity.videoId);
    await expect(cache.get(identity)).resolves.toBeNull();
    await expect(cache.get({ ...identity, videoId: 'xyz987LMN01' })).resolves.not.toBeNull();
    await cache.clearAll();
    await expect(cache.get({ ...identity, videoId: 'xyz987LMN01' })).resolves.toBeNull();
  });
});
