import type { TranscriptSegment } from '../domain/transcript';

const normalizedWords = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

/** Rows such as “[Music]” or “♪”. They last until the words begin, so they must not be joined to them. */
const isSoundOnly = (text: string) =>
  normalizedWords(text.replace(/[[(（【][^\])）】]*[\])）】]/g, ' ')) === '';

/** Tidies a caption file, where automatic captions repeat and break up what was said. */
export function normalizeTranscript(input: TranscriptSegment[]): TranscriptSegment[] {
  const sorted = input
    .filter(
      (segment) =>
        Number.isFinite(segment.startMs) &&
        segment.startMs >= 0 &&
        Number.isFinite(segment.durationMs) &&
        segment.durationMs >= 0 &&
        segment.text.trim(),
    )
    .map((segment) => ({ ...segment, text: segment.text.replace(/\s+/g, ' ').trim() }))
    .sort((left, right) => left.startMs - right.startMs);

  const rolled: TranscriptSegment[] = [];
  for (const segment of sorted) {
    const previous = rolled.at(-1);
    if (previous && !isSoundOnly(previous.text) && !isSoundOnly(segment.text)) {
      const previousWords = normalizedWords(previous.text);
      const currentWords = normalizedWords(segment.text);
      const closeInTime = segment.startMs <= previous.startMs + previous.durationMs + 350;
      if (closeInTime && currentWords.startsWith(previousWords) && currentWords !== previousWords) {
        const endMs = Math.max(
          previous.startMs + previous.durationMs,
          segment.startMs + segment.durationMs,
        );
        rolled[rolled.length - 1] = {
          ...segment,
          startMs: previous.startMs,
          durationMs: endMs - previous.startMs,
        };
        continue;
      }
      // The same words after the first ones ended were said, or sung, twice.
      const isSaidAgain =
        currentWords === previousWords && segment.startMs >= previous.startMs + previous.durationMs;
      if (closeInTime && previousWords.startsWith(currentWords) && !isSaidAgain) continue;
    }
    rolled.push(segment);
  }

  const merged: TranscriptSegment[] = [];
  for (const segment of rolled) {
    const previous = merged.at(-1);
    if (previous && !isSoundOnly(previous.text) && !isSoundOnly(segment.text)) {
      const gap = segment.startMs - (previous.startMs + previous.durationMs);
      if (gap >= 0 && gap <= 350 && (previous.text.length < 12 || previous.durationMs < 400)) {
        const endMs = Math.max(
          previous.startMs + previous.durationMs,
          segment.startMs + segment.durationMs,
        );
        merged[merged.length - 1] = {
          ...previous,
          durationMs: endMs - previous.startMs,
          text: `${previous.text} ${segment.text}`.replace(/\s+/g, ' ').trim(),
        };
        continue;
      }
    }
    merged.push(segment);
  }

  return merged.map((segment, ordinal) => ({
    ...segment,
    id: `${segment.startMs}-${ordinal}`,
  }));
}
