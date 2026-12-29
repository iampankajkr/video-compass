import { expect, it, vi } from 'vitest';
import { answerQuestion } from './answerEngine';

it('keeps only citations that exist in the transcript', async () => {
  const generateStructured = vi.fn().mockResolvedValue({
    value: { answer: 'Tokens.', lines: [1, 0, 99, 1] },
    model: 'chosen-model',
  });
  const result = await answerQuestion({
    segments: [{ id: 's1', startMs: 4_000, durationMs: 1_000, text: 'A token is a word piece.' }],
    question: 'What is a "token"?',
    history: [],
    model: 'chosen-model',
    apiKey: 'secret',
    adapter: { id: 'gemini', validateConnection: vi.fn(), generateStructured },
  });
  expect(result).toEqual({
    answer: 'Tokens.',
    citations: [{ startMs: 4_000, text: 'A token is a word piece.' }],
  });
  expect(generateStructured.mock.calls[0]![0].prompt).not.toContain('secret');
});
