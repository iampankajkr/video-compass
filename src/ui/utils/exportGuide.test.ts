import { expect, it } from 'vitest';
import { guideFileName, guideToMarkdown } from './exportGuide';

it('exports notes with links to each moment and escapes Markdown', () => {
  const url = 'https://www.youtube.com/watch?v=abc123DEF45';
  const markdown = guideToMarkdown({
    video: { videoId: 'abc123DEF45', title: 'Tokens [part *1*]', url, durationMs: 90_000 },
    transcriptLanguage: 'en',
    generatedAt: '2026-09-28T00:00:00.000Z',
    provider: 'gemini',
    model: 'chosen-model',
    summary: 'Summary.',
    keyIdeas: ['Idea'],
    intendedAudience: 'Beginners',
    learningOutcomes: ['Outcome'],
    chapters: [
      {
        title: 'Start',
        startMs: 65_000,
        endMs: 80_000,
        summary: 'Intro.',
        learningOutcome: 'Outcome',
        sourceSegmentIds: ['s1'],
        essential: true,
      },
    ],
    suggestedQuestions: [],
  });
  expect(markdown).toContain('# Tokens \\[part \\*1\\*\\]');
  expect(markdown).toContain(`[1:05](${url}&t=65s) **Start** (essential): Intro.`);
});

it('makes safe file names', () => {
  expect(guideFileName('A/B: "Tokens"?')).toBe('A-B-Tokens.md');
  expect(guideFileName('???')).toBe('video-guide.md');
});
