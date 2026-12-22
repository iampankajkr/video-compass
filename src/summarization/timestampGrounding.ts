import { VideoDigestSchema, type ProviderId, type VideoDigest } from '../domain/digest';
import type { TranscriptSegment } from '../domain/transcript';
import type { VideoRef } from '../domain/video';
import { DigestDraftSchema, type DigestDraft } from './schemas';

export type GroundingContext = {
  video: VideoRef;
  transcriptLanguage: string;
  provider: ProviderId;
  model: string;
  generatedAt: string;
};

export function groundDigest(
  input: DigestDraft,
  segments: TranscriptSegment[],
  context: GroundingContext,
): VideoDigest {
  const draft = DigestDraftSchema.parse(input);
  const indexById = new Map(segments.map((segment, index) => [segment.id, index]));
  const chapters = draft.chapters.map((chapter) => {
    const startIndex = indexById.get(chapter.startSegmentId);
    const endIndex = indexById.get(chapter.endSegmentId);
    if (startIndex === undefined || endIndex === undefined || startIndex > endIndex) {
      throw new Error('A chapter contains unknown or reversed transcript references.');
    }
    const sources = segments.slice(startIndex, endIndex + 1);
    const first = sources[0]!;
    const last = sources.at(-1)!;
    return {
      title: chapter.title,
      startMs: first.startMs,
      endMs: last.startMs + last.durationMs,
      summary: chapter.summary,
      learningOutcome: chapter.learningOutcome,
      sourceSegmentIds: sources.map(({ id }) => id),
      essential: chapter.essential,
    };
  });
  return VideoDigestSchema.parse({ ...context, ...draft, chapters });
}
