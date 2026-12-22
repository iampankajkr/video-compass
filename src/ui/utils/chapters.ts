import type { VideoDigest } from '../../domain/digest';

export type ChapterSpan = VideoDigest['chapters'][number] & { index: number; untilMs: number };

/** Chapters in playing order, each running until the next one starts. */
export function chapterSpans({ chapters, video }: VideoDigest): ChapterSpan[] {
  const ordered = [...chapters].sort((left, right) => left.startMs - right.startMs);
  return ordered.map((chapter, index) => ({
    ...chapter,
    index,
    untilMs: Math.max(
      chapter.startMs,
      ordered[index + 1]?.startMs ?? Math.max(video.durationMs, chapter.endMs),
    ),
  }));
}

export function currentChapter(spans: ChapterSpan[], currentMs: number | null): ChapterSpan | null {
  if (currentMs === null) return null;
  return spans.findLast((span) => span.startMs <= currentMs) ?? null;
}

export function essentialMs(spans: ChapterSpan[]): number {
  return spans.reduce(
    (total, span) => total + (span.essential ? span.untilMs - span.startMs : 0),
    0,
  );
}
