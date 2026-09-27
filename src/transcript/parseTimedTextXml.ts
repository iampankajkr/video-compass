import type { TranscriptSegment } from '../domain/transcript';

export function parseTimedTextXml(raw: string): TranscriptSegment[] {
  const document = new DOMParser().parseFromString(raw, 'application/xml');
  if (document.querySelector('parsererror')) throw new Error('Invalid timed-text XML payload.');

  const segments = Array.from(document.querySelectorAll('text')).flatMap((element, ordinal) => {
    const text = (element.textContent ?? '').replace(/\s+/g, ' ').trim();
    if (!text) return [];
    const startSeconds = Number(element.getAttribute('start'));
    const durationSeconds = element.hasAttribute('dur') ? Number(element.getAttribute('dur')) : 0;
    if (
      !Number.isFinite(startSeconds) ||
      startSeconds < 0 ||
      !Number.isFinite(durationSeconds) ||
      durationSeconds < 0
    ) {
      throw new Error('Invalid timed-text XML timing.');
    }
    const startMs = Math.round(startSeconds * 1_000);
    return [
      {
        id: `${startMs}-${ordinal}`,
        startMs,
        durationMs: Math.round(durationSeconds * 1_000),
        text,
      },
    ];
  });

  if (segments.length === 0) throw new Error('Caption payload contains no timed text.');
  return segments;
}
