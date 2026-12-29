import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PanelController } from './hooks/usePanelController';
import { Panel } from './Panel';
import type { VideoSession } from './state/panelReducer';

const video = {
  videoId: 'abc123DEF45',
  title: 'Introduction to LLMs',
  url: 'https://www.youtube.com/watch?v=abc123DEF45',
  durationMs: 600_000,
};
const track = (id: string, languageName: string, kind: 'manual' | 'automatic') => ({
  id,
  languageCode: id,
  languageName,
  kind,
  isTranslatable: true,
});
const chapter = (title: string, startMs: number, essential: boolean) => ({
  title,
  startMs,
  endMs: startMs + 60_000,
  summary: `${title} explained.`,
  sourceSegmentIds: ['s1'],
  essential,
});
const digest = {
  video,
  transcriptLanguage: 'en',
  generatedAt: '2026-09-28T00:00:00.000Z',
  provider: 'gemini' as const,
  model: 'chosen-model',
  summary: 'A clear introduction to language models.',
  keyIdeas: ['Models predict tokens'],
  intendedAudience: 'Beginners',
  chapters: [chapter('Tokens', 0, true), chapter('History', 180_000, false)],
  kind: 'lesson' as const,
  suggestedQuestions: ['What is a token?'],
};
const segments = [
  { id: 's1', startMs: 0, durationMs: 5_000, text: 'Tokens are model inputs.' },
  { id: 's2', startMs: 200_000, durationMs: 5_000, text: 'Attention connects context.' },
];

const quiz = {
  questions: [
    {
      question: 'What does a model predict?',
      options: ['A video', 'A token', 'A person'],
      correct: 1,
      explanation: 'It predicts tokens.',
      startMs: 200_000,
    },
    {
      question: 'What does attention do?',
      options: ['Plays music', 'Connects context', 'Removes text'],
      correct: 1,
      explanation: 'It connects context.',
      startMs: null,
    },
  ],
};

function setup(
  session: Partial<VideoSession> | null = {},
  overrides: Partial<PanelController> = {},
): PanelController {
  const controller = {
    settings: {
      connection: { provider: 'gemini', model: 'chosen-model', remember: true },
      hasKey: true,
      captionLanguage: 'en',
      guideLanguage: 'English',
    },
    screen: { kind: 'video', videoId: video.videoId },
    session: session && {
      context: {
        video,
        isMusic: false,
        tracks: [track('en', 'English', 'automatic'), track('es', 'Spanish', 'manual')],
        selectedTrackId: 'en',
      },
      digest: null,
      work: null,
      guideError: null,
      transcript: { status: 'idle' },
      chat: [],
      quiz: { status: 'idle' },
      asked: [],
      replacedTrackId: null,
      ...session,
    },
    library: [],
    refresh: vi.fn(),
    seek: vi.fn(),
    readPlayback: vi.fn().mockResolvedValue(190_000),
    loadTranscript: vi.fn(),
    generate: vi.fn(),
    cancel: vi.fn(),
    selectTrack: vi.fn(),
    ask: vi.fn(),
    startQuiz: vi.fn(),
    answerQuiz: vi.fn(),
    nextQuestion: vi.fn(),
    restartQuiz: vi.fn(),
    openWindow: vi.fn(),
    detached: false,
    openVideo: vi.fn(),
    removeGuide: vi.fn(),
    savePreferences: vi.fn(),
    requestPermission: vi.fn(),
    connect: vi.fn(),
    disconnect: vi.fn(),
    ...overrides,
  } as unknown as PanelController;
  render(<Panel controller={controller} />);
  return controller;
}
const tab = (name: string) => screen.getByRole('tab', { name });

describe('panel', () => {
  it('starts a guide and changes captions', async () => {
    const user = userEvent.setup();
    const controller = setup();
    await user.selectOptions(screen.getByLabelText('Captions'), 'es');
    expect(controller.selectTrack).toHaveBeenCalledWith('es');
    await user.click(screen.getByRole('button', { name: 'Create guide' }));
    expect(controller.generate).toHaveBeenCalled();
  });

  it('offers the transcript to someone without a key', async () => {
    const user = userEvent.setup();
    const controller = setup(
      {},
      {
        settings: {
          connection: null,
          hasKey: false,
          captionLanguage: 'en',
          guideLanguage: 'English',
        },
      },
    );
    expect(screen.queryByRole('button', { name: 'Create guide' })).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Search the transcript' }));
    expect(controller.loadTranscript).toHaveBeenCalled();
  });

  it('filters to essential chapters, marks the current one, and jumps', async () => {
    const user = userEvent.setup();
    const controller = setup({ digest });
    expect(await screen.findByText('Now: History')).toBeInTheDocument();
    expect(screen.getByText(/Short on time/)).toHaveTextContent('3 min of 10 min');
    await user.click(screen.getByRole('switch', { name: 'Essentials only' }));
    expect(screen.queryByText('History explained.')).not.toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Jump to 0:00 — Tokens' }));
    expect(controller.seek).toHaveBeenCalledWith(0);
    await user.click(screen.getByRole('button', { name: 'Redo' }));
    expect(controller.generate).toHaveBeenCalledWith(true);
  });

  it('asks suggested and typed questions, and links answers to the video', async () => {
    const user = userEvent.setup();
    const controller = setup({ digest });
    await user.click(tab('Ask'));
    await user.click(screen.getByRole('button', { name: 'What is a token?' }));
    expect(controller.ask).toHaveBeenCalledWith('What is a token?');
    await user.type(screen.getByLabelText('Your question'), 'Who is this for?{Enter}');
    expect(controller.ask).toHaveBeenLastCalledWith('Who is this for?');
  });

  it('jumps to the moment an answer cites', async () => {
    const user = userEvent.setup();
    const controller = setup({
      chat: [
        {
          id: 'q1',
          question: 'Why?',
          answer: { answer: 'Because.', citations: [{ startMs: 200_000, text: 'Attention.' }] },
        },
      ],
    });
    await user.click(tab('Ask'));
    await user.click(screen.getByRole('button', { name: 'Jump to 3:20' }));
    expect(controller.seek).toHaveBeenCalledWith(200_000);
  });

  it('searches the transcript', async () => {
    const user = userEvent.setup();
    setup({ transcript: { status: 'ready', segments } });
    await user.click(tab('Transcript'));
    await user.type(screen.getByLabelText('Search transcript'), 'attention');
    expect(screen.getByRole('status')).toHaveTextContent('1 match');
    expect(screen.queryByText('Tokens are model inputs.')).not.toBeInTheDocument();
    await user.type(screen.getByLabelText('Search transcript'), 'xyz');
    expect(screen.getByRole('status')).toHaveTextContent('Nobody says');
  });

  it('starts a quiz', async () => {
    const user = userEvent.setup();
    const controller = setup({ digest });
    await user.click(tab('Quiz'));
    await user.click(screen.getByRole('button', { name: 'Start quiz' }));
    expect(controller.startQuiz).toHaveBeenCalled();
  });

  it('shows what was right and wrong after an answer', async () => {
    const user = userEvent.setup();
    const controller = setup({ quiz: { status: 'ready', quiz, answers: [0], position: 0 } });
    await user.click(tab('Quiz'));
    expect(screen.getByText('Question 1 of 2')).toBeVisible();
    expect(screen.getByText('Not quite')).toBeVisible();
    expect(screen.getByRole('button', { name: 'A token, correct answer' })).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'A video, your answer, not correct' }),
    ).toBeDisabled();
    await user.click(screen.getByRole('button', { name: /Watch this part 3:20/ }));
    expect(controller.seek).toHaveBeenCalledWith(200_000);
    await user.click(screen.getByRole('button', { name: 'Next question' }));
    expect(controller.nextQuestion).toHaveBeenCalled();
  });

  it('gives a score and points back to what was missed', async () => {
    const user = userEvent.setup();
    setup({ quiz: { status: 'ready', quiz, answers: [1, 0], position: 2 } });
    await user.click(tab('Quiz'));
    expect(screen.getByRole('heading', { name: '1 of 2 correct' })).toBeVisible();
    expect(screen.getByText('What does attention do?')).toBeVisible();
    expect(screen.queryByText('What does a model predict?')).not.toBeInTheDocument();
  });

  it('does not present a song as a lesson', async () => {
    const user = userEvent.setup();
    setup({ digest: { ...digest, kind: 'song' } });
    expect(screen.getByRole('heading', { name: 'Themes' })).toBeVisible();
    expect(screen.queryByText('Who it is for')).not.toBeInTheDocument();
    await user.click(tab('Quiz'));
    expect(screen.getByText(/looks like a song/)).toBeVisible();
  });

  const song = {
    context: {
      video,
      isMusic: true,
      tracks: [track('en', 'English', 'automatic')],
      selectedTrackId: 'en',
    },
    transcript: {
      status: 'ready' as const,
      segments: [
        {
          id: 's1',
          startMs: 180_000,
          durationMs: 8_000,
          text: '♪ We walked home along the river ♪ ♪ And counted every single light ♪',
        },
        { id: 's2', startMs: 188_000, durationMs: 8_000, text: '♪ Until the morning came again ♪' },
      ],
    },
  };

  it('opens a song as lyrics that follow the video, without a guide or a quiz', async () => {
    const user = userEvent.setup();
    // The video is at 3:10.
    const controller = setup({ ...song, digest });
    expect(screen.getAllByRole('tab').map((item) => item.textContent)).toEqual(['Lyrics', 'Ask']);
    expect(screen.queryByText(digest.summary)).not.toBeInTheDocument();
    const current = await screen.findByRole('button', { current: true });
    expect(current).toHaveTextContent('Until the morning came again');
    await user.click(screen.getByRole('button', { name: 'And counted every single light' }));
    expect(controller.seek).toHaveBeenCalledWith(expect.closeTo(184_000, -3));
    expect(screen.getByText(/some words may be wrong/)).toBeVisible();
  });

  it('switches a music video between lyrics and a guide', async () => {
    const user = userEvent.setup();
    setup(song);
    await user.click(screen.getByRole('button', { name: 'Show the guide instead' }));
    expect(tab('Guide')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Quiz')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Show lyrics' }));
    expect(tab('Lyrics')).toHaveAttribute('aria-selected', 'true');
  });

  it('offers lyrics when only the guide recognises a song', async () => {
    const user = userEvent.setup();
    setup({
      context: { ...song.context, isMusic: false },
      transcript: song.transcript,
      digest: { ...digest, kind: 'song' },
    });
    expect(tab('Guide')).toHaveAttribute('aria-selected', 'true');
    await user.click(screen.getByRole('button', { name: 'Show lyrics' }));
    expect(tab('Lyrics')).toHaveAttribute('aria-selected', 'true');
  });

  it('says so when the captions of a song hold no words', () => {
    const segments = [{ id: 's1', startMs: 0, durationMs: 9_000, text: '[Music]' }];
    setup({ ...song, transcript: { status: 'ready', segments } });
    expect(screen.getByRole('heading', { name: 'No lyrics for this song' })).toBeVisible();
  });

  it('opens in a larger window', async () => {
    const user = userEvent.setup();
    const controller = setup();
    await user.click(screen.getByRole('button', { name: 'Open in a larger window' }));
    expect(controller.openWindow).toHaveBeenCalled();
  });

  it('stays in place while a quiz is being written', () => {
    setup({ quiz: { status: 'loading' } });
    expect(screen.getByRole('button', { name: 'Open in a larger window' })).toBeDisabled();
  });

  it('moves between tabs with the arrow keys', async () => {
    const user = userEvent.setup();
    setup();
    await user.click(tab('Guide'));
    await user.keyboard('{ArrowRight}');
    expect(tab('Ask')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Ask')).toHaveFocus();
  });

  it('explains a failure and retries', async () => {
    const user = userEvent.setup();
    const controller = setup({
      guideError: { code: 'PROVIDER_RATE_LIMITED', message: 'x', retryable: true },
    });
    expect(screen.getByRole('alert')).toHaveTextContent('Wait about a minute');
    await user.click(within(screen.getByRole('alert')).getByRole('button'));
    expect(controller.generate).toHaveBeenCalledWith(false);
  });

  it('names a substituted caption language', () => {
    setup({ replacedTrackId: 'es' });
    expect(screen.getByText(/only shares the English transcript/)).toHaveTextContent(
      'instead of Spanish',
    );
  });

  it('lists saved guides when no video is open, and confirms before deleting all', async () => {
    const user = userEvent.setup();
    const controller = setup(null, {
      screen: {
        kind: 'empty',
        error: { code: 'UNSUPPORTED_PAGE', message: 'x', retryable: false },
      },
      library: [digest],
    });
    expect(screen.getByRole('heading', { name: 'Open a YouTube video' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: /^Introduction to LLMs/ }));
    expect(controller.openVideo).toHaveBeenCalledWith(video.videoId);
    await user.click(screen.getByRole('button', { name: 'Settings' }));
    await user.click(screen.getByRole('button', { name: 'Delete all saved guides' }));
    expect(controller.removeGuide).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: 'Delete all' }));
    expect(controller.removeGuide).toHaveBeenCalledWith(null);
  });
});
