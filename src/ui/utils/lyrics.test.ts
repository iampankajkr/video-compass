import { describe, expect, it } from 'vitest';
import { splitLyrics, toVerses } from './lyrics';

const row = (startMs: number, durationMs: number, text: string) => ({
  id: `${startMs}`,
  startMs,
  durationMs,
  text,
});

describe('splitting a caption row into lyric lines', () => {
  it('uses note marks when the captions have them', () => {
    expect(splitLyrics('♪ Walking home at night ♪ ♪ Counting every light ♪')).toEqual([
      'Walking home at night',
      'Counting every light',
    ]);
  });

  it('uses the capital letter that starts each line, but not the word I or a name near the end', () => {
    expect(
      splitLyrics('Walking home again when I am tired Counting every light along the way to Rome'),
    ).toEqual(['Walking home again when I am tired', 'Counting every light along the way to Rome']);
  });

  it('uses punctuation, and otherwise lines of similar length', () => {
    expect(splitLyrics('we walked along the river, we never said a word at all')).toEqual([
      'we walked along the river,',
      'we never said a word at all',
    ]);
    expect(splitLyrics('one two three four five six seven eight nine ten')).toEqual([
      'one two three four five',
      'six seven eight nine ten',
    ]);
    expect(splitLyrics('夜の道を歩いて帰るたびに小さな光をひとつずつ数えていた')).toHaveLength(2);
  });

  it('leaves out marks for music and sounds', () => {
    expect(splitLyrics('[Music] ♪ (applause)')).toEqual([]);
    expect(splitLyrics('[संगीत] घर की ओर चलते हुए')).toEqual(['घर की ओर चलते हुए']);
  });
});

describe('timing lyrics', () => {
  it('spreads the lines of a row over its time, longer lines for longer', () => {
    const [verse] = toVerses([row(4_000, 6_000, '♪ aaaa aaaa ♪ ♪ aaaa aaaa aaaa aaaa ♪')]);
    expect(verse!.lines.map(({ startMs }) => startMs)).toEqual([4_000, 5_929]);
  });

  it('keeps a verse together when it also holds its translation', () => {
    const text = 'Hum ghar chale the raat ko We were walking home at night '.repeat(2);
    const [verse] = toVerses([row(4_000, 3_000, text)]);
    expect(verse).toMatchObject({ isWhole: true });
    expect(new Set(verse!.lines.map(({ startMs }) => startMs))).toEqual(new Set([4_000]));
  });

  it('shows music on its own before, between and after the words', () => {
    const verses = toVerses([
      row(12_000, 40_000, 'we walked along the river'),
      row(52_000, 3_000, '[Music]'),
      row(55_000, 4_000, 'and home again'),
    ]);
    expect(verses.map(({ startMs, isInstrumental }) => [startMs, isInstrumental])).toEqual([
      [0, true],
      [12_000, false],
      [18_000, true],
      [55_000, false],
    ]);
  });
});
