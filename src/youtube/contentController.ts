import { parseWatchVideoId } from './parseVideoUrl';

export type VideoChangedEvent = {
  type: 'VIDEO_CHANGED';
  videoId: string | null;
};

export type SeekResult =
  | { ok: true; seconds: number }
  | { ok: false; reason: 'VIDEO_CHANGED' | 'VIDEO_NOT_FOUND' | 'INVALID_TIME' };

export type ContentEnvironment = {
  getUrl: () => string;
  getVideo: () => HTMLVideoElement | null;
  eventTarget: EventTarget;
  observeUrlChanges: (callback: () => void) => () => void;
  notify: (event: VideoChangedEvent) => void;
};

export type ContentController = {
  start: () => void;
  stop: () => void;
  seek: (expectedVideoId: string, seconds: number) => SeekResult;
  playback: (expectedVideoId: string) => { currentMs: number } | null;
};

const NAVIGATION_EVENTS = ['yt-navigate-finish', 'popstate', 'hashchange'] as const;

export function createContentController(env: ContentEnvironment): ContentController {
  let lastVideoId: string | null | undefined;
  let stopObserving: (() => void) | undefined;
  let started = false;

  const reportCurrentVideo = () => {
    const videoId = parseWatchVideoId(env.getUrl());
    if (videoId === lastVideoId) return;
    lastVideoId = videoId;
    env.notify({ type: 'VIDEO_CHANGED', videoId });
  };

  return {
    start() {
      if (started) return;
      started = true;
      for (const eventName of NAVIGATION_EVENTS) {
        env.eventTarget.addEventListener(eventName, reportCurrentVideo);
      }
      stopObserving = env.observeUrlChanges(reportCurrentVideo);
      reportCurrentVideo();
    },

    stop() {
      if (!started) return;
      for (const eventName of NAVIGATION_EVENTS) {
        env.eventTarget.removeEventListener(eventName, reportCurrentVideo);
      }
      stopObserving?.();
      stopObserving = undefined;
      started = false;
    },

    playback(expectedVideoId) {
      if (parseWatchVideoId(env.getUrl()) !== expectedVideoId) return null;
      // The player element shows ads too, and an ad's clock says nothing about the video.
      const video = env.getVideo();
      if (!video || video.closest('.ad-showing')) return null;
      return { currentMs: Math.round(video.currentTime * 1_000) };
    },

    seek(expectedVideoId, seconds) {
      if (!Number.isFinite(seconds)) return { ok: false, reason: 'INVALID_TIME' };
      if (parseWatchVideoId(env.getUrl()) !== expectedVideoId) {
        return { ok: false, reason: 'VIDEO_CHANGED' };
      }

      const video = env.getVideo();
      if (!video) return { ok: false, reason: 'VIDEO_NOT_FOUND' };

      const maximum = Number.isFinite(video.duration) ? Math.max(0, video.duration) : seconds;
      const clamped = Math.min(Math.max(0, seconds), maximum);
      video.currentTime = clamped;
      return { ok: true, seconds: clamped };
    },
  };
}

export function observeBrowserUrlChanges(callback: () => void): () => void {
  const root = document.documentElement;
  if (!root) return () => undefined;

  const observer = new MutationObserver(callback);
  observer.observe(root, { childList: true, subtree: true });
  return () => observer.disconnect();
}
