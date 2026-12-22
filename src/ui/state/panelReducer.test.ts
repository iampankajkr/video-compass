import { describe, expect, it } from 'vitest';
import { initialPanelState, panelReducer, type PanelAction } from './panelReducer';

const track = (id: string) => ({
  id,
  languageCode: id,
  languageName: id,
  kind: 'manual' as const,
  isTranslatable: false,
});
const contextFor = (videoId: string) => ({
  video: {
    videoId,
    title: 'LLMs',
    url: `https://www.youtube.com/watch?v=${videoId}`,
    durationMs: 60_000,
  },
  tracks: [track('en'), track('fr')],
  selectedTrackId: 'en',
});
const A = 'abc123DEF45';
const B = 'ZYX987abc01';
const run = (...actions: PanelAction[]) => actions.reduce(panelReducer, initialPanelState);
const open = (videoId: string): PanelAction => ({
  type: 'CONTEXT',
  context: contextFor(videoId),
  saved: null,
});
const start: PanelAction = { type: 'GUIDE_START', videoId: A, operationId: 'op-1' };
const failed = { code: 'CAPTION_REQUEST_REJECTED' as const, message: 'Failed.', retryable: true };

describe('panel reducer', () => {
  it('keeps each video’s work while another one is open', () => {
    const state = run(
      open(A),
      { type: 'ASKED', videoId: A, id: 'q1', question: 'Why?' },
      open(B),
      { type: 'ANSWERED', videoId: A, id: 'q1', answer: { answer: 'Because.', citations: [] } },
      { type: 'OPENING', videoId: A },
    );
    expect(state.screen).toEqual({ kind: 'video', videoId: A });
    expect(state.sessions[A]?.chat[0]?.answer?.answer).toBe('Because.');
  });

  it('shows loading, not the previous video, while a new one opens', () => {
    expect(run(open(A), { type: 'OPENING', videoId: B }).screen).toEqual({ kind: 'loading' });
  });

  it('ignores progress from a replaced operation', () => {
    const state = run(open(A), start);
    const next = panelReducer(state, {
      type: 'GUIDE_PROGRESS',
      videoId: A,
      operationId: 'old',
      stage: 'analyzing',
      completed: 2,
      total: 3,
    });
    expect(next.sessions[A]?.work).toEqual(state.sessions[A]?.work);
  });

  it('reports failures, but not a cancellation the viewer asked for', () => {
    const fail = (
      error: typeof failed | { code: 'OPERATION_CANCELLED'; message: string; retryable: boolean },
    ) =>
      run(open(A), start, { type: 'GUIDE_FAILED', videoId: A, operationId: 'op-1', error })
        .sessions[A];
    expect(fail(failed)).toMatchObject({ work: null, guideError: failed });
    expect(
      fail({ code: 'OPERATION_CANCELLED', message: 'Cancelled.', retryable: true }),
    ).toMatchObject({ work: null, guideError: null });
  });

  it('records a substituted caption language until another is chosen', () => {
    const replaced = run(open(A), {
      type: 'TRANSCRIPT_READY',
      videoId: A,
      trackId: 'fr',
      segments: [],
    });
    expect(replaced.sessions[A]).toMatchObject({
      replacedTrackId: 'en',
      context: { selectedTrackId: 'fr' },
    });
    expect(
      panelReducer(replaced, { type: 'SELECT_TRACK', videoId: A, trackId: 'en' }).sessions[A],
    ).toMatchObject({ replacedTrackId: null, transcript: { status: 'idle' } });
  });
});
