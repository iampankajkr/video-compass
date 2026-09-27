import type { TranscriptSegment } from '../domain/transcript';

function decodeCaptionText(text: string): string {
  const document = new DOMParser().parseFromString(text, 'text/html');
  return (document.body.textContent ?? '').replace(/\s+/g, ' ').trim();
}

export function parseJson3(raw: string): TranscriptSegment[] {
  const payload: unknown = JSON.parse(raw);
  if (typeof payload !== 'object' || payload === null) {
    throw new Error('Invalid JSON3 caption payload.');
  }
  const record = payload as Record<string, unknown>;
  if (!Array.isArray(record.events)) throw new Error('Invalid JSON3 caption payload.');

  const segments: TranscriptSegment[] = [];
  record.events.forEach((event: unknown, ordinal: number) => {
    if (typeof event !== 'object' || event === null) return;
    const eventRecord = event as Record<string, unknown>;
    if (!Array.isArray(eventRecord.segs)) return;
    const text = decodeCaptionText(
      eventRecord.segs
        .map((segment: unknown) => {
          if (typeof segment !== 'object' || segment === null) return '';
          const segmentRecord = segment as Record<string, unknown>;
          return typeof segmentRecord.utf8 === 'string' ? segmentRecord.utf8 : '';
        })
        .join(''),
    );
    if (!text) return;

    const startMs = Number(eventRecord.tStartMs);
    const durationMs = eventRecord.dDurationMs === undefined ? 0 : Number(eventRecord.dDurationMs);
    if (
      !Number.isFinite(startMs) ||
      startMs < 0 ||
      !Number.isFinite(durationMs) ||
      durationMs < 0
    ) {
      throw new Error('Invalid JSON3 caption timing.');
    }

    segments.push({ id: `${startMs}-${ordinal}`, startMs, durationMs, text });
  });

  if (segments.length === 0) throw new Error('Caption payload contains no timed text.');
  return segments;
}
