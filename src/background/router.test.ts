import { describe, expect, it, vi } from 'vitest';
import { createBackgroundRouter, type RouterDependencies } from './router';

const video = {
  videoId: 'abc123DEF45',
  title: 'Understanding LLMs',
  url: 'https://www.youtube.com/watch?v=abc123DEF45',
  durationMs: 60_000,
};
const track = {
  id: 'en-manual',
  languageCode: 'en',
  languageName: 'English',
  kind: 'manual' as const,
  isTranslatable: true,
  baseUrl: 'https://www.youtube.com/api/timedtext?signed=private',
};
const segments = [{ id: 's1', startMs: 0, durationMs: 10_000, text: 'Tokens.' }];
const digest = {
  video,
  transcriptLanguage: 'en',
  generatedAt: '2026-09-28T00:00:00.000Z',
  provider: 'openai' as const,
  model: 'chosen-model',
  summary: 'Summary',
  keyIdeas: ['Tokens'],
  intendedAudience: 'Beginners',
  learningOutcomes: ['Explain tokens'],
  chapters: [
    {
      title: 'Tokens',
      startMs: 0,
      endMs: 10_000,
      summary: 'Tokens.',
      learningOutcome: 'Explain tokens.',
      sourceSegmentIds: ['s1'],
    },
  ],
};

function dependencies(overrides: Partial<RouterDependencies> = {}): RouterDependencies {
  return {
    getActiveTab: vi.fn().mockResolvedValue({ id: 7, url: video.url }),
    probe: vi.fn().mockResolvedValue({ ok: true, video, tracks: [track] }),
    sendToTab: vi.fn().mockResolvedValue({ ok: true, segments }),
    emit: vi.fn(),
    settings: {
      getPublicSettings: vi.fn().mockResolvedValue({
        connection: { provider: 'openai', model: 'chosen-model', remember: false },
        captionLanguage: 'en',
      }),
      getApiKey: vi.fn().mockResolvedValue('secret'),
      saveConnection: vi.fn(),
      setCaptionLanguage: vi.fn(),
      forgetConnection: vi.fn(),
    },
    hasProviderPermission: vi.fn().mockResolvedValue(true),
    adapterFor: vi.fn().mockReturnValue({ validateConnection: vi.fn() }),
    generateDigest: vi.fn().mockResolvedValue(digest),
    cache: {
      get: vi.fn().mockResolvedValue(null),
      put: vi.fn(),
      clearVideo: vi.fn(),
      clearAll: vi.fn(),
    },
    hash: vi.fn().mockResolvedValue('a'.repeat(64)),
    ...overrides,
  };
}

describe('background router', () => {
  it('probes the active YouTube tab and strips signed caption URLs', async () => {
    const deps = dependencies();
    const router = createBackgroundRouter(deps);
    const response = await router.handle({ type: 'GET_VIDEO_CONTEXT' });
    expect(response).toMatchObject({ ok: true, data: { video, tracks: [{ id: track.id }] } });
    expect(JSON.stringify(response)).not.toContain('signed=private');
  });

  it('requires provider permission and validates before saving a key', async () => {
    const saveConnection = vi.fn();
    const validateConnection = vi.fn().mockResolvedValue({ model: 'chosen-model' });
    const missing = createBackgroundRouter(
      dependencies({
        hasProviderPermission: vi.fn().mockResolvedValue(false),
        settings: { ...dependencies().settings, saveConnection },
        adapterFor: vi.fn().mockReturnValue({ validateConnection }),
      }),
    );
    await expect(
      missing.handle({
        type: 'CONNECT_PROVIDER',
        provider: 'openai',
        model: 'chosen-model',
        apiKey: 'secret',
        remember: false,
      }),
    ).resolves.toMatchObject({ ok: false, error: { code: 'PROVIDER_PERMISSION_MISSING' } });
    expect(validateConnection).not.toHaveBeenCalled();
    expect(saveConnection).not.toHaveBeenCalled();

    const deps = dependencies({
      settings: { ...dependencies().settings, saveConnection },
      adapterFor: vi.fn().mockReturnValue({ validateConnection }),
    });
    await createBackgroundRouter(deps).handle({
      type: 'CONNECT_PROVIDER',
      provider: 'openai',
      model: 'chosen-model',
      apiKey: 'secret',
      remember: false,
    });
    expect(validateConnection).toHaveBeenCalledBefore(saveConnection);
  });

  it('re-probes, fetches captions in the content script, caches, and emits a digest', async () => {
    const deps = dependencies();
    const router = createBackgroundRouter(deps);
    const response = await router.handle({
      type: 'GENERATE_DIGEST',
      videoId: video.videoId,
      operationId: 'op-1',
      trackId: track.id,
    });
    expect(response).toMatchObject({ ok: true });
    expect(deps.probe).toHaveBeenCalledWith(7, video.videoId);
    expect(deps.sendToTab).toHaveBeenCalledWith(7, {
      type: 'FETCH_TRANSCRIPT',
      videoId: video.videoId,
      track,
    });
    expect(deps.cache.put).toHaveBeenCalled();
    expect(deps.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'DIGEST_READY', tabId: 7 }),
    );
  });

  it('never emits or caches a stale result after a video change', async () => {
    let resolveDigest!: (value: typeof digest) => void;
    const pending = new Promise<typeof digest>((resolve) => (resolveDigest = resolve));
    const deps = dependencies({ generateDigest: vi.fn().mockReturnValue(pending) });
    const router = createBackgroundRouter(deps);
    const generation = router.handle({
      type: 'GENERATE_DIGEST',
      videoId: video.videoId,
      operationId: 'op-stale',
      trackId: track.id,
    });
    await vi.waitFor(() => expect(deps.generateDigest).toHaveBeenCalled());
    await router.handleContentMessage({ type: 'VIDEO_CHANGED', videoId: 'ZYX987abc01' }, 7);
    resolveDigest(digest);
    await generation;
    expect(deps.cache.put).not.toHaveBeenCalled();
    expect(deps.emit).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'DIGEST_READY' }));
  });
});
