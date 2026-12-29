import { browser } from 'wxt/browser';
import {
  createContentController,
  observeBrowserUrlChanges,
} from '../src/youtube/contentController';
import { appError } from '../src/domain/errors';
import { CaptionTrackSourceSchema } from '../src/domain/video';
import { fetchTranscript } from '../src/youtube/fetchTranscript';
import { parseWatchVideoId } from '../src/youtube/parseVideoUrl';
import { shareReads } from '../src/youtube/shareReads';
import { readTranscriptPanel, type TranscriptPanelResult } from '../src/youtube/transcriptPanel';

export default defineContentScript({
  // YouTube moves between pages without reloading, so this must already be running on the home
  // page to notice a video being opened.
  matches: ['https://www.youtube.com/*'],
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

    const sharePanelRead = shareReads<TranscriptPanelResult>();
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
        message.type === 'READ_PLAYBACK' &&
        typeof message.videoId === 'string'
      ) {
        sendResponse(controller.playback(message.videoId));
        return true;
      }
      if (
        typeof message === 'object' &&
        message !== null &&
        message.type === 'FETCH_TRANSCRIPT' &&
        typeof message.videoId === 'string'
      ) {
        const track = CaptionTrackSourceSchema.safeParse(message.track);
        if (!track.success) {
          sendResponse({
            ok: false,
            error: appError('CAPTION_SCHEMA_CHANGED', 'The caption track is not supported.'),
          });
          return true;
        }
        const videoId = message.videoId;
        const isCurrentVideo = () => parseWatchVideoId(window.location.href) === videoId;
        fetchTranscript(track.data, {
          isCurrentVideo,
          fetchText: async (url) => {
            const response = await fetch(url, { credentials: 'include' });
            return { ok: response.ok, text: await response.text() };
          },
          readPanel: () =>
            sharePanelRead(videoId, () =>
              readTranscriptPanel({
                document,
                videoId,
                isCurrentVideo,
                durationMs: () =>
                  typeof message.durationMs === 'number' && message.durationMs > 0
                    ? message.durationMs
                    : null,
                sleep: (milliseconds) =>
                  new Promise((resolve) => setTimeout(resolve, milliseconds)),
              }),
            ),
        })
          .catch(() => ({
            ok: false,
            error: appError('CAPTION_REQUEST_REJECTED', 'The transcript could not be read.', true),
          }))
          .then(sendResponse);
        return true;
      }
      return undefined;
    });

    controller.start();
  },
});
