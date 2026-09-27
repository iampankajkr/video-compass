import { describe, expect, it, vi } from 'vitest';
import { createContentController } from './contentController';
import { parseWatchVideoId } from './parseVideoUrl';

function makeVideo(duration = 200) {
  const video = document.createElement('video');
  Object.defineProperty(video, 'duration', { value: duration, configurable: true });
  video.currentTime = 0;
  return video;
}

describe('parseWatchVideoId', () => {
  it('extracts a standard watch video ID', () => {
    expect(parseWatchVideoId('https://www.youtube.com/watch?v=abc123XYZ09&t=30')).toBe(
      'abc123XYZ09',
    );
  });

  it('rejects unrelated pages and invalid IDs', () => {
    expect(parseWatchVideoId('https://www.youtube.com/')).toBeNull();
    expect(parseWatchVideoId('https://example.com/watch?v=abc123XYZ09')).toBeNull();
    expect(parseWatchVideoId('https://www.youtube.com/watch?v=too-short')).toBeNull();
    expect(parseWatchVideoId('not a url')).toBeNull();
  });
});

describe('content controller', () => {
  it('deduplicates navigation notifications by video ID', () => {
    let url = 'https://www.youtube.com/watch?v=abc123XYZ09';
    const eventTarget = new EventTarget();
    let observed: (() => void) | undefined;
    const notify = vi.fn();
    const controller = createContentController({
      getUrl: () => url,
      getVideo: () => null,
      eventTarget,
      observeUrlChanges: (callback) => {
        observed = callback;
        return () => undefined;
      },
      notify,
    });

    controller.start();
    eventTarget.dispatchEvent(new Event('yt-navigate-finish'));
    observed?.();
    url = 'https://www.youtube.com/watch?v=ZYX987abc01';
    eventTarget.dispatchEvent(new Event('popstate'));
    observed?.();

    expect(notify.mock.calls.map(([event]) => event.videoId)).toEqual([
      'abc123XYZ09',
      'ZYX987abc01',
    ]);
  });

  it('resolves a replaced video element at seek time and clamps the time', () => {
    const first = makeVideo();
    const replacement = makeVideo(120);
    let activeVideo = first;
    const controller = createContentController({
      getUrl: () => 'https://www.youtube.com/watch?v=abc123XYZ09',
      getVideo: () => activeVideo,
      eventTarget: new EventTarget(),
      observeUrlChanges: () => () => undefined,
      notify: () => undefined,
    });

    activeVideo = replacement;
    expect(controller.seek('abc123XYZ09', 175)).toEqual({ ok: true, seconds: 120 });
    expect(first.currentTime).toBe(0);
    expect(replacement.currentTime).toBe(120);
  });

  it('refuses stale or non-finite seeks', () => {
    const video = makeVideo();
    const controller = createContentController({
      getUrl: () => 'https://www.youtube.com/watch?v=abc123XYZ09',
      getVideo: () => video,
      eventTarget: new EventTarget(),
      observeUrlChanges: () => () => undefined,
      notify: () => undefined,
    });

    expect(controller.seek('ZYX987abc01', 75)).toEqual({
      ok: false,
      reason: 'VIDEO_CHANGED',
    });
    expect(controller.seek('abc123XYZ09', Number.NaN)).toEqual({
      ok: false,
      reason: 'INVALID_TIME',
    });
    expect(video.currentTime).toBe(0);
  });
});
