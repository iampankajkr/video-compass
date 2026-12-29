import { afterEach, describe, expect, it, vi } from 'vitest';
import automaticResponse from '../../tests/fixtures/youtube/automatic-player-response.json';
import changedResponse from '../../tests/fixtures/youtube/changed-schema-player-response.json';
import manualResponse from '../../tests/fixtures/youtube/manual-player-response.json';
import noCaptionsResponse from '../../tests/fixtures/youtube/no-captions-player-response.json';
import { probeYouTubePage } from './captionProbe';
import { executeCaptionProbe } from './executeProbe';

type YouTubeWindow = Window & {
  ytInitialPlayerResponse?: unknown;
  ytcfg?: { get: (key: string) => unknown };
};

const youtubeWindow = window as YouTubeWindow;

afterEach(() => {
  delete youtubeWindow.ytInitialPlayerResponse;
  delete youtubeWindow.ytcfg;
  document.body.replaceChildren();
  vi.unstubAllGlobals();
});

describe('probeYouTubePage', () => {
  it('sanitizes a manual track from the initial player response', async () => {
    youtubeWindow.ytInitialPlayerResponse = manualResponse;

    const result = await probeYouTubePage('abc123XYZ09');

    expect(result).toEqual({
      ok: true,
      video: {
        videoId: 'abc123XYZ09',
        title: 'Introduction to language models',
        url: 'https://www.youtube.com/watch?v=abc123XYZ09',
        durationMs: 600_000,
      },
      isMusic: false,
      tracks: [
        {
          id: '.en',
          languageCode: 'en',
          languageName: 'English',
          kind: 'manual',
          isTranslatable: true,
          baseUrl: 'https://www.youtube.com/api/timedtext?v=abc123XYZ09&lang=en&signature=fixture',
        },
      ],
      defaultTrackId: '.en',
    });
    expect(JSON.stringify(result)).not.toContain('must-not-escape');
  });

  it('reports which track YouTube treats as the default', async () => {
    const [english] = manualResponse.captions.playerCaptionsTracklistRenderer.captionTracks;
    youtubeWindow.ytInitialPlayerResponse = {
      ...manualResponse,
      captions: {
        playerCaptionsTracklistRenderer: {
          captionTracks: [{ ...english, languageCode: 'ar', vssId: '.ar' }, english],
          audioTracks: [{ defaultCaptionTrackIndex: 1 }],
        },
      },
    };

    await expect(probeYouTubePage('abc123XYZ09')).resolves.toMatchObject({
      ok: true,
      tracks: [{ id: '.ar' }, { id: '.en' }],
      defaultTrackId: '.en',
    });
  });

  it('recognises music, with or without captions', async () => {
    const microformat = { playerMicroformatRenderer: { category: 'Music' } };
    youtubeWindow.ytInitialPlayerResponse = { ...manualResponse, microformat };
    await expect(probeYouTubePage('abc123XYZ09')).resolves.toMatchObject({
      ok: true,
      isMusic: true,
    });
    const { videoId } = noCaptionsResponse.videoDetails;
    youtubeWindow.ytInitialPlayerResponse = { ...noCaptionsResponse, microformat };
    await expect(probeYouTubePage(videoId)).resolves.toMatchObject({
      ok: false,
      error: { code: 'LYRICS_UNAVAILABLE' },
    });
  });

  it('uses an existing player method when the initial response is absent', async () => {
    const player = document.createElement('div') as HTMLDivElement & {
      getPlayerResponse: () => unknown;
    };
    player.id = 'movie_player';
    player.getPlayerResponse = () => automaticResponse;
    document.body.append(player);

    const result = await probeYouTubePage('abc123XYZ09');

    expect(result).toMatchObject({
      ok: true,
      tracks: [{ kind: 'automatic', languageName: 'English (auto-generated)' }],
    });
  });

  it('falls back to the page InnerTube configuration', async () => {
    youtubeWindow.ytcfg = {
      get: (key) =>
        key === 'INNERTUBE_API_KEY'
          ? 'fixture-key'
          : key === 'INNERTUBE_CONTEXT'
            ? { client: { clientName: 'WEB', clientVersion: 'fixture' } }
            : undefined,
    };
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: () => Promise.resolve(manualResponse),
    });
    vi.stubGlobal('fetch', fetchMock);

    const result = await probeYouTubePage('abc123XYZ09');

    expect(result.ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledWith(
      '/youtubei/v1/player?key=fixture-key',
      expect.objectContaining({ method: 'POST', credentials: 'same-origin' }),
    );
  });

  it('distinguishes no captions, changed schema, and mismatched videos', async () => {
    youtubeWindow.ytInitialPlayerResponse = noCaptionsResponse;
    await expect(probeYouTubePage('abc123XYZ09')).resolves.toMatchObject({
      ok: false,
      error: { code: 'CAPTIONS_UNAVAILABLE' },
    });

    youtubeWindow.ytInitialPlayerResponse = changedResponse;
    await expect(probeYouTubePage('abc123XYZ09')).resolves.toMatchObject({
      ok: false,
      error: { code: 'CAPTION_SCHEMA_CHANGED' },
    });

    youtubeWindow.ytInitialPlayerResponse = manualResponse;
    await expect(probeYouTubePage('ZYX987abc01')).resolves.toMatchObject({
      ok: false,
      error: { code: 'VIDEO_CHANGED' },
    });
  });

  it('returns a typed failure when the fallback request is rejected', async () => {
    youtubeWindow.ytcfg = {
      get: (key) =>
        key === 'INNERTUBE_API_KEY'
          ? 'fixture-key'
          : key === 'INNERTUBE_CONTEXT'
            ? { client: { clientName: 'WEB' } }
            : undefined,
    };
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('signed-url=secret')));

    const result = await probeYouTubePage('abc123XYZ09');

    expect(result).toMatchObject({
      ok: false,
      error: { code: 'CAPTION_REQUEST_REJECTED', retryable: true },
    });
    expect(JSON.stringify(result)).not.toContain('secret');
  });
});

describe('executeCaptionProbe', () => {
  it('executes in the main world and rejects invalid injected output', async () => {
    const executeScript = vi.fn().mockResolvedValue([{ frameId: 0, result: { unsafe: true } }]);

    const result = await executeCaptionProbe(42, 'abc123XYZ09', { executeScript });

    expect(executeScript).toHaveBeenCalledWith(
      expect.objectContaining({
        target: { tabId: 42 },
        world: 'MAIN',
        args: ['abc123XYZ09'],
      }),
    );
    expect(result).toMatchObject({
      ok: false,
      error: { code: 'CAPTION_SCHEMA_CHANGED' },
    });
  });
});
