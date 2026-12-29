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
const segments = [
  {
    id: 's1',
    startMs: 0,
    durationMs: 10_000,
    text: 'Language models split text into tokens and learn to predict which one comes next in a sentence.',
  },
];
const digest = {
  video,
  transcriptLanguage: 'en',
  generatedAt: '2026-09-28T00:00:00.000Z',
  provider: 'openai' as const,
  model: 'chosen-model',
  summary: 'Summary',
  keyIdeas: ['Tokens'],
  intendedAudience: 'Beginners',
  chapters: [
    {
      title: 'Tokens',
      startMs: 0,
      endMs: 10_000,
      summary: 'Tokens.',
      sourceSegmentIds: ['s1'],
      essential: true,
    },
  ],
  kind: 'lesson' as const,
  suggestedQuestions: [],
};

function dependencies(overrides: Partial<RouterDependencies> = {}): RouterDependencies {
  return {
    getActiveTab: vi.fn().mockResolvedValue({ id: 7, url: video.url }),
    probe: vi
      .fn()
      .mockResolvedValue({ ok: true, video, tracks: [track], defaultTrackId: track.id }),
    sendToTab: vi.fn().mockResolvedValue({ ok: true, segments }),
    emit: vi.fn(),
    openVideo: vi.fn(),
    wait: vi.fn().mockResolvedValue(undefined),
    createQuiz: vi.fn().mockResolvedValue({ questions: [] }),
    answerQuestion: vi.fn().mockResolvedValue({ answer: 'Tokens.', citations: [] }),
    settings: {
      getPublicSettings: vi.fn().mockResolvedValue({
        connection: { provider: 'openai', model: 'chosen-model', remember: false },
        captionLanguage: 'en',
        guideLanguage: 'English',
      }),
      getApiKey: vi.fn().mockResolvedValue('secret'),
      saveConnection: vi.fn(),
      savePreferences: vi.fn(),
      forgetConnection: vi.fn(),
    },
    hasProviderPermission: vi.fn().mockResolvedValue(true),
    adapterFor: vi.fn().mockReturnValue({ validateConnection: vi.fn() }),
    generateDigest: vi.fn().mockResolvedValue(digest),
    cache: {
      get: vi.fn().mockResolvedValue(null),
      list: vi.fn().mockResolvedValue([digest]),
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
      durationMs: video.durationMs,
    });
    expect(deps.cache.put).toHaveBeenCalled();
    expect(deps.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'DIGEST_READY', tabId: 7 }),
    );
  });

  it('believes that a video has no captions only when the answer does not change', async () => {
    const none = {
      ok: false,
      error: { code: 'CAPTIONS_UNAVAILABLE', message: 'No captions.', retryable: false },
    };
    const ready = { ok: true, video, tracks: [track], defaultTrackId: track.id };
    const late = vi.fn().mockResolvedValueOnce(none).mockResolvedValue(ready);
    await expect(
      createBackgroundRouter(dependencies({ probe: late })).handle({ type: 'GET_VIDEO_CONTEXT' }),
    ).resolves.toMatchObject({ ok: true });

    const never = vi.fn().mockResolvedValue(none);
    await expect(
      createBackgroundRouter(dependencies({ probe: never })).handle({ type: 'GET_VIDEO_CONTEXT' }),
    ).resolves.toMatchObject({ ok: false, error: { code: 'CAPTIONS_UNAVAILABLE' } });
    expect(never.mock.calls.length).toBeLessThan(10);
  });

  it('selects the preferred caption language instead of the first track', async () => {
    const arabic = { ...track, id: 'ar-manual', languageCode: 'ar', languageName: 'Arabic' };
    const probe = vi
      .fn()
      .mockResolvedValue({ ok: true, video, tracks: [arabic, track], defaultTrackId: track.id });
    const response = await createBackgroundRouter(dependencies({ probe })).handle({
      type: 'GET_VIDEO_CONTEXT',
    });
    expect(response).toMatchObject({ ok: true, data: { selectedTrackId: track.id } });
  });

  it('labels a panel transcript with the default track, not the requested one', async () => {
    const arabic = { ...track, id: 'ar-manual', languageCode: 'ar', languageName: 'Arabic' };
    const deps = dependencies({
      probe: vi
        .fn()
        .mockResolvedValue({ ok: true, video, tracks: [arabic, track], defaultTrackId: track.id }),
      sendToTab: vi.fn().mockResolvedValue({ ok: true, source: 'panel', segments }),
    });
    await createBackgroundRouter(deps).handle({
      type: 'GENERATE_DIGEST',
      videoId: video.videoId,
      operationId: 'op-panel',
      trackId: arabic.id,
    });
    expect(deps.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'TRANSCRIPT_READY', trackId: track.id }),
    );
  });

  it('passes the specific caption failure through to the panel', async () => {
    const error = { code: 'CAPTIONS_UNAVAILABLE', message: 'No transcript.', retryable: true };
    const deps = dependencies({ sendToTab: vi.fn().mockResolvedValue({ ok: false, error }) });
    await createBackgroundRouter(deps).handle({
      type: 'GENERATE_DIGEST',
      videoId: video.videoId,
      operationId: 'op-failed',
      trackId: track.id,
    });
    expect(deps.emit).toHaveBeenCalledWith(
      expect.objectContaining({ type: 'OPERATION_FAILED', error }),
    );
    expect(deps.generateDigest).not.toHaveBeenCalled();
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

  it('waits for YouTube to finish switching to the new video', async () => {
    const stale = {
      ok: false,
      error: { code: 'VIDEO_CHANGED', message: 'Changed.', retryable: true },
    };
    const probe = vi
      .fn()
      .mockResolvedValueOnce(stale)
      .mockResolvedValueOnce(stale)
      .mockResolvedValue({ ok: true, video, tracks: [track], defaultTrackId: track.id });
    await expect(
      createBackgroundRouter(dependencies({ probe })).handle({ type: 'GET_VIDEO_CONTEXT' }),
    ).resolves.toMatchObject({ ok: true });
    expect(probe).toHaveBeenCalledTimes(3);
  });

  it.each([
    ['https://www.youtube.com/', 'UNSUPPORTED_PAGE'],
    ['https://www.youtube.com/shorts/abc123DEF45', 'UNSUPPORTED_VIDEO_STATE'],
    [undefined, 'UNSUPPORTED_PAGE'],
  ])('explains why %s has no video', async (url, code) => {
    const getActiveTab = vi.fn().mockResolvedValue({ id: 7, url });
    await expect(
      createBackgroundRouter(dependencies({ getActiveTab })).handle({ type: 'GET_VIDEO_CONTEXT' }),
    ).resolves.toMatchObject({ ok: false, error: { code } });
  });

  it('acts on the window the panel belongs to', async () => {
    const deps = dependencies();
    await createBackgroundRouter(deps).handle({ type: 'GET_VIDEO_CONTEXT', windowId: 42 });
    expect(deps.getActiveTab).toHaveBeenCalledWith(42);
  });

  it('serves the transcript without an AI key and reads it only once', async () => {
    const deps = dependencies();
    vi.mocked(deps.settings.getApiKey).mockResolvedValue(null);
    const router = createBackgroundRouter(deps);
    const command = { type: 'GET_TRANSCRIPT', videoId: video.videoId, trackId: track.id };
    await expect(router.handle(command)).resolves.toMatchObject({ ok: true, data: { segments } });
    await router.handle(command);
    expect(deps.sendToTab).toHaveBeenCalledTimes(1);
  });

  it('answers a question, and does not touch the page without a key', async () => {
    const command = {
      type: 'ASK_VIDEO',
      videoId: video.videoId,
      trackId: track.id,
      question: 'What is a token?',
    };
    const deps = dependencies();
    await expect(createBackgroundRouter(deps).handle(command)).resolves.toMatchObject({
      ok: true,
      data: { answer: 'Tokens.' },
    });
    const locked = dependencies();
    vi.mocked(locked.settings.getApiKey).mockResolvedValue(null);
    await expect(createBackgroundRouter(locked).handle(command)).resolves.toMatchObject({
      ok: false,
      error: { code: 'KEY_MISSING' },
    });
    expect(locked.sendToTab).not.toHaveBeenCalled();
  });

  it('writes a new guide when asked to redo one that is saved', async () => {
    const deps = dependencies();
    vi.mocked(deps.cache.get).mockResolvedValue(digest);
    const router = createBackgroundRouter(deps);
    const command = {
      type: 'GENERATE_DIGEST',
      videoId: video.videoId,
      operationId: 'op',
      trackId: track.id,
    };
    await router.handle(command);
    expect(deps.generateDigest).not.toHaveBeenCalled();
    await router.handle({ ...command, force: true });
    expect(deps.generateDigest).toHaveBeenCalledTimes(1);
  });

  it('makes a quiz in the guide language without repeating earlier questions', async () => {
    const deps = dependencies();
    const router = createBackgroundRouter(deps);
    const command = {
      type: 'MAKE_QUIZ',
      videoId: video.videoId,
      trackId: track.id,
      avoid: ['What is a token?'],
    };
    await expect(router.handle(command)).resolves.toMatchObject({ ok: true });
    expect(deps.createQuiz).toHaveBeenCalledWith(
      expect.objectContaining({ language: 'English', avoid: ['What is a token?'], segments }),
    );
  });

  it('never sends a video without words to the AI', async () => {
    const music = [{ id: 's1', startMs: 0, durationMs: 10_000, text: '[Music]' }];
    const deps = dependencies({
      sendToTab: vi.fn().mockResolvedValue({ ok: true, segments: music }),
    });
    const router = createBackgroundRouter(deps);
    const identity = { videoId: video.videoId, trackId: track.id };
    for (const command of [
      { type: 'MAKE_QUIZ', ...identity },
      { type: 'ASK_VIDEO', question: 'What is said?', history: [], ...identity },
    ]) {
      await expect(router.handle(command)).resolves.toMatchObject({
        ok: false,
        error: { code: 'NO_SPEECH' },
      });
    }
    expect(deps.createQuiz).not.toHaveBeenCalled();
    expect(deps.answerQuestion).not.toHaveBeenCalled();
  });
});
