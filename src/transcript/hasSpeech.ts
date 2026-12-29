import type { TranscriptSegment } from '../domain/transcript';

const MIN_WORDS = 15;
const MIN_LETTERS = MIN_WORDS * 5;

/**
 * Captions of instrumental music hold marks such as "[Music]" or "♪", and sometimes one misheard word
 * repeated for an hour. Counting different words tells those apart from speech and lyrics.
 */
export function hasSpeech(segments: TranscriptSegment[]): boolean {
  const words = new Set<string>();
  let letters = 0;
  for (const { text } of segments) {
    const spoken = text.replace(/[[(（【][^\])）】]*[\])）】]/g, ' ').toLowerCase();
    for (const word of spoken.match(/[\p{L}\p{M}\p{N}]+/gu) ?? []) {
      if (words.has(word)) continue;
      words.add(word);
      letters += word.length;
      // Languages such as Japanese do not put spaces between words, so length counts too.
      if (words.size >= MIN_WORDS || letters >= MIN_LETTERS) return true;
    }
  }
  return false;
}
