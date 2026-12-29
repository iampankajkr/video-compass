import { expect, it } from 'vitest';
import { hasSpeech } from './hasSpeech';

const lines = (...texts: string[]) =>
  texts.map((text, index) => ({ id: `${index}`, startMs: index, durationMs: 1, text }));

it('finds no speech in marks for music and sounds', () => {
  expect(hasSpeech(lines('[Music]', '♪ ♪', '(applause)', '[Music]'))).toBe(false);
  expect(hasSpeech(lines(...Array.from({ length: 60 }, () => '[संगीत]')))).toBe(false);
});

it('ignores a misheard word that repeats through a long piece of music', () => {
  expect(hasSpeech(lines(...Array.from({ length: 90 }, () => 'so [Music] so'), 'hmm'))).toBe(false);
});

it('finds speech and lyrics, with or without spaces between words', () => {
  expect(
    hasSpeech(
      lines(
        '♪ We sing about the long road home tonight ♪',
        'and everyone who waited there until morning',
      ),
    ),
  ).toBe(true);
  expect(
    hasSpeech(
      lines(
        'この動画では言語モデルが次の単語をどのように予測するのかを説明します。',
        '最初に文章を小さな部品に分けて、それぞれを数字の並びに置き換えます。',
        '次に注意機構が文脈の中で関係のある部品どうしを結びつけます。',
      ),
    ),
  ).toBe(true);
});
