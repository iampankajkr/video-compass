import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { PanelController } from './hooks/usePanelController';
import { Panel } from './Panel';

const context = {
  video: {
    videoId: 'abc123DEF45',
    title: 'Introduction to LLMs',
    url: 'https://www.youtube.com/watch?v=abc123DEF45',
    durationMs: 125_000,
  },
  tracks: [
    {
      id: 'en-auto',
      languageCode: 'en',
      languageName: 'English',
      kind: 'automatic' as const,
      isTranslatable: true,
    },
    {
      id: 'es',
      languageCode: 'es',
      languageName: 'Spanish',
      kind: 'manual' as const,
      isTranslatable: true,
    },
  ],
  selectedTrackId: 'en-auto',
};
const digest = {
  video: context.video,
  transcriptLanguage: 'en',
  generatedAt: '2026-09-28T00:00:00.000Z',
  provider: 'openai' as const,
  model: 'chosen-model',
  summary: 'A clear introduction to language models.',
  keyIdeas: ['Tokens', 'Prediction'],
  intendedAudience: 'Beginners',
  learningOutcomes: ['Explain token prediction'],
  chapters: [
    {
      title: 'Tokens',
      startMs: 65_000,
      endMs: 90_000,
      summary: 'Token basics.',
      learningOutcome: 'Define tokens.',
      sourceSegmentIds: ['s1'],
    },
  ],
};

function controller(state: PanelController['state']): PanelController {
  return {
    state,
    refresh: vi.fn(),
    generate: vi.fn(),
    cancel: vi.fn(),
    seek: vi.fn(),
    selectTrack: vi.fn(),
    requestPermission: vi.fn(),
    connect: vi.fn(),
    setCaptionLanguage: vi.fn(),
    disconnect: vi.fn(),
    clearCache: vi.fn(),
  } as unknown as PanelController;
}

describe('learning side panel', () => {
  it('shows caption provenance and starts generation', async () => {
    const user = userEvent.setup();
    const value = controller({
      status: 'ready',
      connection: { provider: 'openai', model: 'chosen-model', remember: false },
      captionLanguage: 'en',
      context,
    });
    render(<Panel controller={value} />);
    expect(screen.getByText('Automatic captions')).toBeVisible();
    await user.selectOptions(screen.getByLabelText('Captions'), 'es');
    expect(value.selectTrack).toHaveBeenCalledWith('es');
    await user.click(screen.getByRole('button', { name: 'Create learning guide' }));
    expect(value.generate).toHaveBeenCalled();
  });

  it('switches result tabs, filters locally, and seeks from timestamps', async () => {
    const user = userEvent.setup();
    const value = controller({
      status: 'complete',
      connection: { provider: 'openai', model: 'chosen-model', remember: false },
      captionLanguage: 'en',
      context,
      operationId: 'op-1',
      digest,
      cached: true,
      segments: [
        { id: 's1', startMs: 65_000, durationMs: 5_000, text: 'Tokens are model inputs.' },
        { id: 's2', startMs: 75_000, durationMs: 5_000, text: 'Attention connects context.' },
      ],
    });
    render(<Panel controller={value} />);
    expect(screen.getByText('Saved result')).toBeVisible();
    expect(screen.getByText(digest.summary)).toBeVisible();

    await user.click(screen.getByRole('tab', { name: 'Timeline' }));
    await user.click(screen.getByRole('button', { name: 'Jump to 1:05 — Tokens' }));
    expect(value.seek).toHaveBeenCalledWith(65_000);

    await user.click(screen.getByRole('tab', { name: 'Transcript' }));
    await user.type(screen.getByLabelText('Search transcript'), 'attention');
    expect(screen.getByText('Attention connects context.')).toBeVisible();
    expect(screen.queryByText('Tokens are model inputs.')).not.toBeInTheDocument();
    await user.clear(screen.getByLabelText('Search transcript'));
    await user.type(screen.getByLabelText('Search transcript'), 'missing');
    expect(screen.getByText(/No transcript lines match/)).toBeVisible();
  });
});
