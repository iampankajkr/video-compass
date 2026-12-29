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
  isMusic: false,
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
  activity: null,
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

  it('counts only the first answer, and moves on only after one', () => {
    const question = {
      question: 'Why?',
      options: ['a', 'b', 'c'],
      correct: 1,
      explanation: 'Because.',
      startMs: 0,
    };
    const quiz = { questions: [question, question] };
    const state = run(
      open(A),
      { type: 'QUIZ_LOADING', videoId: A },
      { type: 'QUIZ_READY', videoId: A, quiz },
      { type: 'QUIZ_NEXT', videoId: A },
      { type: 'QUIZ_ANSWERED', videoId: A, option: 2 },
      { type: 'QUIZ_ANSWERED', videoId: A, option: 1 },
      { type: 'QUIZ_NEXT', videoId: A },
    );
    expect(state.sessions[A]?.quiz).toMatchObject({ answers: [2], position: 1 });
    const again = panelReducer(state, { type: 'QUIZ_RESTARTED', videoId: A });
    expect(again.sessions[A]?.quiz).toMatchObject({ answers: [], position: 0 });
  });

  it('remembers every question asked, and starts over when nothing new is left', () => {
    const quizOf = (question: string) => ({
      questions: [
        { question, options: ['a', 'b', 'c'], correct: 0, explanation: 'x', startMs: null },
      ],
    });
    const state = run(
      open(A),
      { type: 'QUIZ_READY', videoId: A, quiz: quizOf('First?') },
      { type: 'QUIZ_LOADING', videoId: A },
      { type: 'QUIZ_READY', videoId: A, quiz: quizOf('Second?') },
      { type: 'QUIZ_FAILED', videoId: A, error: failed },
    );
    expect(state.sessions[A]?.asked).toEqual(['First?', 'Second?']);
    const error = { code: 'NO_NEW_QUESTIONS' as const, message: 'x', retryable: true };
    const empty = panelReducer(state, { type: 'QUIZ_FAILED', videoId: A, error });
    expect(empty.sessions[A]?.asked).toEqual([]);
  });

  it('brings back questions and a quiz after the panel was closed', () => {
    const chat = [{ id: 'q1', question: 'Why?', answer: { answer: 'Because.', citations: [] } }];
    const state = run({
      type: 'CONTEXT',
      context: contextFor(A),
      saved: null,
      activity: { chat, quiz: null, asked: ['Why?'] },
    });
    expect(state.sessions[A]).toMatchObject({ chat, quiz: { status: 'idle' }, asked: ['Why?'] });
  });
});
