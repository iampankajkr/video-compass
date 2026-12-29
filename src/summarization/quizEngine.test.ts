import { expect, it, vi } from 'vitest';
import { balanceLengths, createQuiz, findMoment, isSameQuestion, partsForQuiz } from './quizEngine';

const segments = [
  { id: 'a', startMs: 0, durationMs: 1_000, text: 'Tokens are word pieces.' },
  { id: 'b', startMs: 9_000, durationMs: 1_000, text: 'Attention connects context.' },
];
const question = {
  question: 'What is a token?',
  answer: 'A word piece',
  wrongAnswers: ['A video', 'A person', 'A sound'],
  explanation: 'The video defines it this way.',
  evidence: '',
  line: 2,
};
const make = (questions: Array<typeof question>, avoid: string[] = []) => {
  const generateStructured = vi
    .fn()
    .mockResolvedValue({ value: { questions }, model: 'chosen-model' });
  const result = createQuiz({
    segments,
    language: 'Hindi',
    avoid,
    model: 'chosen-model',
    apiKey: 'secret',
    adapter: { id: 'gemini', validateConnection: vi.fn(), generateStructured },
    random: () => 0,
  });
  return { result, generateStructured };
};

it('mixes the options, keeps track of the right one, and links to the video', async () => {
  const { result, generateStructured } = make(
    [question, { ...question, question: 'What does attention connect?' }],
    ['How do computers store pictures?'],
  );
  const [first] = (await result).questions;
  expect(first!.options).toHaveLength(4);
  expect(first!.correct).not.toBe(0);
  expect(first!.options[first!.correct]).toBe('A word piece');
  expect(first!.startMs).toBe(9_000);
  const { prompt } = generateStructured.mock.calls[0]![0];
  expect(prompt).toContain('How do computers store pictures?');
  expect(prompt).toContain('Hindi');
});

it('drops questions without enough different options, and links that do not exist', async () => {
  const { result } = make([
    { ...question, wrongAnswers: ['a word piece', 'A video', 'A VIDEO'] },
    { ...question, question: 'Kept?', line: 99 },
  ]);
  expect((await result).questions).toMatchObject([{ question: 'Kept?', startMs: null }]);
});

it('fails clearly, after one more try, when no question can be used', async () => {
  const { result, generateStructured } = make([{ ...question, wrongAnswers: ['A word piece'] }]);
  await expect(result).rejects.toMatchObject({ code: 'INVALID_MODEL_OUTPUT' });
  expect(generateStructured).toHaveBeenCalledTimes(2);
});

it('does not let a full stop give the answer away', async () => {
  const { result } = make([{ ...question, answer: 'A word piece.' }]);
  const [first] = (await result).questions;
  expect(first!.options.every((option) => !option.endsWith('.'))).toBe(true);
  expect(first!.options[first!.correct]).toBe('A word piece');
});

it('drops repeated questions, and says so when nothing new is left', async () => {
  const other = { ...question, question: 'Why does attention help a model?' };
  const third = { ...question, question: 'How should someone choose training text?' };
  const fresh = await make([question, other, third], ['What exactly is a token?']).result;
  expect(fresh.questions.map((item) => item.question)).toEqual([other.question, third.question]);
  await expect(make([question], ['What is a token?']).result).rejects.toMatchObject({
    code: 'NO_NEW_QUESTIONS',
  });
});

it('recognises a reworded question', () => {
  expect(isSameQuestion('Why is a causal mask applied?', 'Why is the causal mask applied?')).toBe(
    true,
  );
  expect(
    isSameQuestion('Why is a causal mask applied?', 'What do positional embeddings add?'),
  ).toBe(false);
});

it('lets the right answer be the longest, the shortest or in between', () => {
  const wrong = ['a', 'bb', 'cc', 'longer one', 'longer two', 'longer three'];
  const longerWhen = (value: number) =>
    balanceLengths('right', wrong, () => value).filter((option) => option.length > 5).length;
  expect([0, 0.3, 0.6, 0.9].map(longerWhen)).toEqual([0, 1, 2, 3]);
  expect(balanceLengths('right', ['a', 'b'], () => 0.9)).toEqual(['a', 'b']);
});

it('takes each further quiz from other parts of the video', () => {
  expect(partsForQuiz(300, 5, 0)).toEqual([]);
  expect(partsForQuiz(18, 5, 1)).toEqual([]);
  expect(partsForQuiz(300, 5, 1)[0]).toEqual([21, 40]);
  expect(partsForQuiz(300, 5, 2)[0]).toEqual([41, 60]);
  expect(partsForQuiz(300, 5, 2).at(-1)).toEqual([281, 300]);
});

it('trusts copied words over a miscounted line number', () => {
  const said = [
    'today we look at attention',
    'a word cannot look ahead at',
    'the words that come after it',
    'and that is all for today',
  ].map((text, index) => ({ id: `${index}`, startMs: index * 1_000, durationMs: 1_000, text }));
  const words = 'cannot look ahead at the words that come after';
  expect(findMoment(said, words, 4)).toBe(1_000);
  expect(findMoment(said, 'words nobody says in this video', 4)).toBe(3_000);
  expect(findMoment(said, '', 99)).toBeNull();
});
