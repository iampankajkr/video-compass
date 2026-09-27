import { browser } from 'wxt/browser';
import {
  createContentController,
  observeBrowserUrlChanges,
} from '../src/youtube/contentController';
import { appError } from '../src/domain/errors';
import { CaptionTrackSourceSchema } from '../src/domain/video';
import { normalizeTranscript } from '../src/transcript/normalizeTranscript';
import { parseJson3 } from '../src/transcript/parseJson3';

export default defineContentScript({
  matches: ['https://www.youtube.com/watch*'],
  main() {
    const controller = createContentController({
      getUrl: () => window.location.href,
      getVideo: () => document.querySelector<HTMLVideoElement>('video.html5-main-video'),
      eventTarget: window,
      observeUrlChanges: observeBrowserUrlChanges,
      notify: (event) => {
        browser.runtime.sendMessage(event).catch(() => {
          // The background worker can be unavailable briefly during extension reloads.
        });
      },
    });

    browser.runtime.onMessage.addListener((message, _sender, sendResponse) => {
      if (
        typeof message === 'object' &&
        message !== null &&
        message.type === 'SEEK_CONTENT' &&
        typeof message.videoId === 'string' &&
        typeof message.seconds === 'number'
      ) {
        sendResponse(controller.seek(message.videoId, message.seconds));
        return true;
      }
      if (
        typeof message === 'object' &&
        message !== null &&
        message.type === 'FETCH_TRANSCRIPT' &&
        typeof message.videoId === 'string'
      ) {
        void (async () => {
          try {
            const track = CaptionTrackSourceSchema.parse(message.track);
            const currentVideoId = new URL(window.location.href).searchParams.get('v');
            if (currentVideoId !== message.videoId) {
              return { ok: false, error: appError('VIDEO_CHANGED', 'The video changed.', true) };
            }
            const url = new URL(track.baseUrl);
            url.searchParams.set('fmt', 'json3');
            const response = await fetch(url, { credentials: 'include' });
            if (!response.ok) {
              return {
                ok: false,
                error: appError(
                  'CAPTION_REQUEST_REJECTED',
                  'YouTube rejected the caption request.',
                  true,
                ),
              };
            }
            return { ok: true, segments: normalizeTranscript(parseJson3(await response.text())) };
          } catch {
            return {
              ok: false,
              error: appError(
                'CAPTION_SCHEMA_CHANGED',
                'YouTube returned an unsupported caption format.',
                true,
              ),
            };
          }
        })().then(sendResponse);
        return true;
      }
      return undefined;
    });

    controller.start();
  },
});
