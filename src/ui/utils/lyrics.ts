import type { TranscriptSegment } from '../../domain/transcript';

export type LyricLine = { startMs: number; text: string };

/** One caption row from YouTube. Its start is exact; the start of each line inside it is estimated. */
export type Verse = {
  startMs: number;
  lines: LyricLine[];
  isInstrumental: boolean;
  /** The lines cannot be told apart in time, so they all belong to the moment the verse starts. */
  isWhole: boolean;
};

const MAX_WORDS = 8;
const MIN_WORDS = 3;
const MAX_LETTERS = 48;
const MAX_LETTERS_WITHOUT_SPACES = 18;
/** Slower than this, the singer has stopped and the music goes on alone. */
const SLOWEST_WORD_MS = 1_200;
const INSTRUMENTAL_MS = 8_000;
/** Faster than this, a row holds the words twice: as they are sung, and translated. */
const FASTEST_WORD_MS = 200;

const NOTES = /[♪♫🎵🎶\n]+/u;
/** Writing systems that do not put spaces between words. */
const NO_SPACES = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]/u;
const SOUND = /[[(（【][^\])）】]*[\])）】]/g;

const wordsIn = (text: string) => text.split(' ').filter(Boolean);
const isLong = (text: string) =>
  NO_SPACES.test(text)
    ? text.length > MAX_LETTERS_WITHOUT_SPACES
    : wordsIn(text).length > MAX_WORDS || text.length > MAX_LETTERS;

/** Starts a new line at each word that `isBreak` accepts, unless that leaves only a word or two. */
function breakAt(text: string, isBreak: (word: string, previous: string) => boolean): string[] {
  const lines: string[][] = [[]];
  const words = wordsIn(text);
  words.forEach((word, index) => {
    const line = lines.at(-1)!;
    const enoughBefore = line.length >= MIN_WORDS;
    const enoughAfter = words.length - index >= MIN_WORDS;
    if (enoughBefore && enoughAfter && isBreak(word, line.at(-1)!)) lines.push([word]);
    else line.push(word);
  });
  return lines.map((line) => line.join(' '));
}

function breakEvenly(text: string): string[] {
  const spaced = !NO_SPACES.test(text);
  const units = spaced ? wordsIn(text) : [...text];
  const count = Math.ceil(units.length / (spaced ? MAX_WORDS : MAX_LETTERS_WITHOUT_SPACES));
  const edge = (index: number) => Math.round((index * units.length) / count);
  return Array.from({ length: count }, (_, index) =>
    units
      .slice(edge(index), edge(index + 1))
      .join(spaced ? ' ' : '')
      .trim(),
  );
}

/** YouTube joins several lyric lines into one row. This finds where they were, as far as it shows. */
export function splitLyrics(text: string): string[] {
  const isShouted = !/\p{Ll}/u.test(text);
  const startsLine = (word: string) =>
    !isShouted && /^["'“‘(]*\p{Lu}/u.test(word) && !/^["'“‘(]*I(?:['’]\w+)?$/u.test(word);
  const endsPhrase = (_: string, previous: string) => /[,.;:!?।؟،]["'”’)]*$/u.test(previous);
  return text
    .replace(SOUND, ' ')
    .split(NOTES)
    .map((piece) => piece.replace(/\s+/g, ' ').trim())
    .filter((piece) => /[\p{L}\p{N}]/u.test(piece))
    .flatMap((piece) => (isLong(piece) ? breakAt(piece, startsLine) : [piece]))
    .flatMap((piece) => (isLong(piece) ? breakAt(piece, endsPhrase) : [piece]))
    .flatMap((piece) => (isLong(piece) ? breakEvenly(piece) : [piece]));
}

const instrumental = (startMs: number): Verse => ({
  startMs,
  lines: [{ startMs, text: '♪' }],
  isInstrumental: true,
  isWhole: true,
});

export function toVerses(segments: TranscriptSegment[]): Verse[] {
  const verses: Verse[] = [];
  const addInstrumental = (startMs: number) => {
    if (!verses.at(-1)?.isInstrumental) verses.push(instrumental(startMs));
  };
  if ((segments[0]?.startMs ?? 0) >= INSTRUMENTAL_MS) addInstrumental(0);

  segments.forEach((segment, index) => {
    const lines = splitLyrics(segment.text);
    if (lines.length === 0) {
      addInstrumental(segment.startMs);
      return;
    }
    const nextMs = segments[index + 1]?.startMs ?? segment.startMs + segment.durationMs;
    const availableMs = Math.max(0, nextMs - segment.startMs);
    const words = lines.reduce((total, line) => total + Math.max(1, line.length / 5), 0);
    const sungMs = Math.min(
      availableMs,
      segment.durationMs || availableMs,
      words * SLOWEST_WORD_MS,
    );
    const letters = lines.reduce((total, line) => total + line.length, 0);
    const isWhole = lines.length > 1 && sungMs < words * FASTEST_WORD_MS;
    let before = 0;
    verses.push({
      startMs: segment.startMs,
      isInstrumental: false,
      isWhole,
      lines: lines.map((text) => {
        const startMs = Math.round(segment.startMs + (isWhole ? 0 : before / letters) * sungMs);
        before += text.length;
        return { startMs, text };
      }),
    });
    if (availableMs - sungMs >= INSTRUMENTAL_MS) addInstrumental(segment.startMs + sungMs);
  });
  return verses;
}
