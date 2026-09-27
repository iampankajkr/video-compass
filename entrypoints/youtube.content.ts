import { browser } from 'wxt/browser';
import {
  createContentController,
  observeBrowserUrlChanges,
} from '../src/youtube/contentController';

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
      }
    });

    controller.start();
  },
});
