import { describe, expect, it } from 'vitest';
import { initialPanelState, panelReducer } from './panelReducer';

const connection = { provider: 'openai' as const, model: 'chosen', remember: false };
const context = {
  video: {
    videoId: 'abc123DEF45',
    title: 'LLMs',
    url: 'https://www.youtube.com/watch?v=abc123DEF45',
    durationMs: 60_000,
  },
  tracks: [
    {
      id: 'en',
      languageCode: 'en',
      languageName: 'English',
      kind: 'automatic' as const,
      isTranslatable: false,
    },
  ],
  selectedTrackId: 'en',
};

describe('panel reducer', () => {
  it('moves through setup, ready, and generating states', () => {
    const setup = panelReducer(initialPanelState, {
      type: 'SETTINGS',
      connection: null,
      captionLanguage: 'en',
    });
    expect(setup.status).toBe('setup');
    const connected = panelReducer(setup, { type: 'SETTINGS', connection, captionLanguage: 'en' });
    const ready = panelReducer(connected, { type: 'CONTEXT', context });
    expect(ready.status).toBe('ready');
    expect(panelReducer(ready, { type: 'START', operationId: 'op-1' }).status).toBe('generating');
  });

  it('ignores stale progress and video events', () => {
    let state = panelReducer(initialPanelState, {
      type: 'SETTINGS',
      connection,
      captionLanguage: 'en',
    });
    state = panelReducer(state, { type: 'CONTEXT', context });
    state = panelReducer(state, { type: 'START', operationId: 'op-1' });
    expect(
      panelReducer(state, {
        type: 'PROGRESS',
        operationId: 'old',
        videoId: context.video.videoId,
        stage: 'analyzing',
        completed: 2,
        total: 3,
      }),
    ).toBe(state);
  });
});
