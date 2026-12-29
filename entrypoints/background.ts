import { browser } from 'wxt/browser';
import { keepAlive } from '../src/background/keepAlive';
import { createBackgroundRouter } from '../src/background/router';
import { createDigestCache } from '../src/cache/digestCache';
import { createGeminiAdapter } from '../src/providers/gemini';
import { createOpenAIAdapter } from '../src/providers/openai';
import { containsProviderPermission } from '../src/providers/permissions';
import { createTestingAdapter } from '../src/providers/testing';
import { createSettingsStore } from '../src/settings/settingsStore';
import { answerQuestion } from '../src/summarization/answerEngine';
import { createDigestEngine } from '../src/summarization/digestEngine';
import { createQuiz } from '../src/summarization/quizEngine';
import { hashTranscript } from '../src/transcript/hashTranscript';
import { executeCaptionProbe } from '../src/youtube/executeProbe';

export default defineBackground(() => {
  const settings = createSettingsStore(browser.storage);
  const cache = createDigestCache(browser.storage.local);
  const engine = createDigestEngine();
  const adapters = {
    openai: import.meta.env.MODE === 'testing' ? createTestingAdapter() : createOpenAIAdapter(),
    gemini: createGeminiAdapter(),
  };
  const router = createBackgroundRouter({
    getActiveTab: async (windowId) => {
      const [tab] = await browser.tabs.query({
        active: true,
        ...(windowId === undefined ? { lastFocusedWindow: true } : { windowId }),
      });
      if (tab?.id === undefined) throw new Error('No active tab.');
      return tab.url ? { id: tab.id, url: tab.url } : { id: tab.id };
    },
    openVideo: async (url, windowId) => {
      const [tab] = await browser.tabs.query({
        active: true,
        ...(windowId === undefined ? { lastFocusedWindow: true } : { windowId }),
      });
      // Only a YouTube tab is reused. Other pages may hold unsaved work.
      if (tab?.id !== undefined && tab.url?.startsWith('https://www.youtube.com/')) {
        await browser.tabs.update(tab.id, { url });
      } else {
        await browser.tabs.create({ url, ...(windowId === undefined ? {} : { windowId }) });
      }
    },
    wait: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
    probe: executeCaptionProbe,
    sendToTab: async (tabId, message) => {
      try {
        return await browser.tabs.sendMessage(tabId, message);
      } catch {
        // Tabs opened before the extension was installed or updated have no content script yet.
        await browser.scripting.executeScript({
          target: { tabId },
          files: ['/content-scripts/youtube.js'],
        });
        return browser.tabs.sendMessage(tabId, message);
      }
    },
    emit: (event) =>
      browser.runtime
        .sendMessage(event)
        .then(() => undefined)
        .catch(() => undefined),
    settings,
    hasProviderPermission: containsProviderPermission,
    adapterFor: (provider) => adapters[provider],
    generateDigest: ({ signal, onProgress, ...input }) =>
      engine.generate(
        { ...input, adapter: input.adapter as (typeof adapters)[keyof typeof adapters] },
        onProgress,
        signal,
      ),
    answerQuestion: (input) =>
      answerQuestion({
        ...input,
        adapter: input.adapter as (typeof adapters)[keyof typeof adapters],
      }),
    createQuiz: (input) =>
      createQuiz({
        ...input,
        adapter: input.adapter as (typeof adapters)[keyof typeof adapters],
      }),
    cache,
    hash: hashTranscript,
  });

  const securityReady = settings.initializeSecurity();
  browser.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {
    // Chrome may reject while the extension is reloading in development.
  });

  browser.runtime.onMessage.addListener((message, sender, sendResponse) => {
    const response = securityReady.then<unknown>(() =>
      typeof message === 'object' &&
      message !== null &&
      message.type === 'VIDEO_CHANGED' &&
      sender.tab?.id !== undefined
        ? router.handleContentMessage(message, sender.tab.id)
        : keepAlive(
            () => router.handle(message),
            () => browser.runtime.getPlatformInfo(),
          ),
    );
    response.then(sendResponse).catch(() => sendResponse(undefined));
    return true;
  });
  browser.tabs.onRemoved.addListener((tabId) => router.cancelTab(tabId));
});
