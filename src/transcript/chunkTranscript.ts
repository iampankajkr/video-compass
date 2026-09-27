import type { TranscriptSegment } from '../domain/transcript';

export type TranscriptChunk = {
  index: number;
  estimatedTokens: number;
  segments: TranscriptSegment[];
};

export type ChunkPlan = {
  mode: 'direct' | 'map-reduce';
  estimatedTokens: number;
  chunks: TranscriptChunk[];
};

export type ChunkPlanOptions = {
  directBudget?: number;
  chunkBudget?: number;
  overlapSegments?: number;
};

export function estimateSegmentTokens(segment: TranscriptSegment): number {
  return Math.max(1, Math.ceil((segment.id.length + segment.text.length + 24) / 3));
}

export function planTranscriptChunks(
  segments: TranscriptSegment[],
  options: ChunkPlanOptions = {},
): ChunkPlan {
  const directBudget = options.directBudget ?? 60_000;
  const chunkBudget = options.chunkBudget ?? 20_000;
  const overlapSegments = Math.max(0, Math.floor(options.overlapSegments ?? 2));
  const estimatedTokens = segments.reduce(
    (sum, segment) => sum + estimateSegmentTokens(segment),
    0,
  );
  if (estimatedTokens <= directBudget) {
    return {
      mode: 'direct',
      estimatedTokens,
      chunks: [{ index: 0, estimatedTokens, segments: [...segments] }],
    };
  }

  const chunks: TranscriptChunk[] = [];
  let start = 0;
  while (start < segments.length) {
    let end = start;
    let tokens = 0;
    while (end < segments.length) {
      const next = estimateSegmentTokens(segments[end]!);
      if (end > start && tokens + next > chunkBudget) break;
      tokens += next;
      end += 1;
    }
    const chunkSegments = segments.slice(start, end);
    chunks.push({ index: chunks.length, estimatedTokens: tokens, segments: chunkSegments });
    if (end >= segments.length) break;
    const usableOverlap = Math.min(overlapSegments, Math.max(0, chunkSegments.length - 1));
    start = end - usableOverlap;
  }
  return { mode: 'map-reduce', estimatedTokens, chunks };
}
