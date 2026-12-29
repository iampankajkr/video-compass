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

export function isTranscriptLine(line: number, segments: TranscriptSegment[]): boolean {
  return Number.isInteger(line) && line >= 1 && line <= segments.length;
}

/** Turns line numbers into real times. Chapters that point outside the transcript are dropped. */
export function groundDigest(
  input: DigestDraft,
  segments: TranscriptSegment[],
  context: GroundingContext,
): VideoDigest {
  const draft = DigestDraftSchema.parse(input);
  const inOrder = draft.chapters
    .filter(({ startLine }) => isTranscriptLine(startLine, segments))
    .sort((a, b) => a.startLine - b.startLine)
    .filter(({ startLine }, index, all) => startLine !== all[index - 1]?.startLine);
  if (inOrder.length === 0) throw new Error('No chapter points to a line in the transcript.');
  const chapters = inOrder.map(({ startLine, ...chapter }, index) => {
    const next = inOrder[index + 1]?.startLine ?? segments.length + 1;
    const sources = segments.slice(startLine - 1, next - 1);
    const last = sources.at(-1)!;
    return {
      ...chapter,
      // Nothing in a song or a film is required viewing, whatever the model says.
      essential: chapter.essential && draft.kind === 'lesson',
      startMs: sources[0]!.startMs,
      endMs: last.startMs + last.durationMs,
      sourceSegmentIds: sources.map(({ id }) => id),
    };
  });
  return VideoDigestSchema.parse({ ...context, ...draft, chapters });
}
