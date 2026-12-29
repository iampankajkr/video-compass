import type { z } from 'zod';
import type { DigestCache, DigestCacheIdentity } from '../cache/digestCache';
import type { ProviderId, VideoDigest } from '../domain/digest';
import type { TranscriptSegment } from '../domain/transcript';
import type { VideoRef } from '../domain/video';
import type { Generated, ProviderAdapter } from '../providers/provider';
import { planTranscriptChunks, type ChunkPlanOptions } from '../transcript/chunkTranscript';
import {
  PROMPT_VERSION,
  SYSTEM_INSTRUCTION,
  chunkOutlinePrompt,
  directDigestPrompt,
  reducePrompt,
} from './prompts';
import {
  ChunkOutlineSchema,
  DigestDraftSchema,
  type ChunkOutline,
  type DigestDraft,
} from './schemas';
import { generateWithRepair } from './repair';
import { groundDigest, isTranscriptLine } from './timestampGrounding';

export type DigestProgress = {
  phase: 'mapping' | 'reducing' | 'complete';
  completed: number;
  total: number;
};

type CachePort = Pick<DigestCache, 'get' | 'put'>;

export type DigestEngineInput = {
  video: VideoRef;
  transcriptLanguage: string;
  guideLanguage?: string;
  trackKind?: 'manual' | 'automatic';
  transcriptHash?: string;
  segments: TranscriptSegment[];
  provider: ProviderId;
  model: string;
  apiKey: string;
  adapter: ProviderAdapter;
  generatedAt?: string;
  cache?: CachePort;
};

/** A guide in another language is a different guide, so the language is part of its version. */
export function guideVersion(guideLanguage?: string): string {
  return guideLanguage ? `${PROMPT_VERSION}:${guideLanguage}` : PROMPT_VERSION;
}

function cacheIdentity(input: DigestEngineInput): DigestCacheIdentity | null {
  if (!input.transcriptHash) return null;
  return {
    videoId: input.video.videoId,
    trackLanguage: input.transcriptLanguage,
    trackKind: input.trackKind ?? 'manual',
    transcriptHash: input.transcriptHash,
    provider: input.provider,
    model: input.model,
    promptVersion: guideVersion(input.guideLanguage),
  };
}

function assertNotAborted(signal?: AbortSignal) {
  signal?.throwIfAborted();
}

/**
 * Gemini reads about a million tokens at once. One request for a long video is quicker than many, uses
 * less of a free allowance, and leaves fewer chances to fail.
 */
const DIRECT_BUDGETS: Record<ProviderId, number> = { openai: 60_000, gemini: 250_000 };

/** Chapters with bad references are dropped later, so one good chapter is enough to go on. */
const hasUsableLine = (items: Array<{ startLine: number }>, segments: TranscriptSegment[]) =>
  items.some(({ startLine }) => isTranscriptLine(startLine, segments));

export function createDigestEngine(options: ChunkPlanOptions = {}) {
  return {
    async generate(
      input: DigestEngineInput,
      onProgress: (progress: DigestProgress) => void = () => undefined,
      signal?: AbortSignal,
    ): Promise<VideoDigest> {
      assertNotAborted(signal);
      const identity = cacheIdentity(input);
      if (identity && input.cache) {
        const cached = await input.cache.get(identity);
        if (cached) return cached;
      }

      const generate = <T>(
        request: { prompt: string; schemaName: string },
        schema: z.ZodType<T>,
        isUsable: (value: T) => boolean,
      ) =>
        generateWithRepair(
          input.adapter,
          {
            apiKey: input.apiKey,
            model: input.model,
            instructions: SYSTEM_INSTRUCTION,
            ...request,
          },
          schema,
          isUsable,
          signal,
        );

      const plan = planTranscriptChunks(input.segments, {
        directBudget: DIRECT_BUDGETS[input.provider],
        ...options,
      });
      const lineOf = new Map(input.segments.map(({ id }, index) => [id, index + 1]));
      let result: Generated<DigestDraft>;
      if (plan.mode === 'direct') {
        result = await generate(
          {
            prompt: directDigestPrompt(input.segments, input.video.durationMs, input.guideLanguage),
            schemaName: 'video_digest_draft',
          },
          DigestDraftSchema,
          (candidate) => hasUsableLine(candidate.chapters, input.segments),
        );
      } else {
        const outlines: ChunkOutline[] = [];
        for (let offset = 0; offset < plan.chunks.length; offset += 2) {
          assertNotAborted(signal);
          const batch = plan.chunks.slice(offset, offset + 2);
          const results = await Promise.all(
            batch.map((chunk) =>
              generate(
                {
                  prompt: chunkOutlinePrompt(chunk.segments, lineOf.get(chunk.segments[0]!.id)!),
                  schemaName: 'transcript_chunk_outline',
                },
                ChunkOutlineSchema,
                (outline) => hasUsableLine(outline.points, input.segments),
              ),
            ),
          );
          outlines.push(...results.map(({ value }) => value));
          onProgress({ phase: 'mapping', completed: outlines.length, total: plan.chunks.length });
        }
        assertNotAborted(signal);
        onProgress({ phase: 'reducing', completed: plan.chunks.length, total: plan.chunks.length });
        const seenPoints = new Set<string>();
        const deduplicatedOutlines = outlines.map((outline) => ({
          points: outline.points.filter((point) => {
            const key = `${point.title}|${point.summary}|${point.startLine}`;
            if (seenPoints.has(key)) return false;
            seenPoints.add(key);
            return true;
          }),
        }));
        result = await generate(
          {
            prompt: reducePrompt(
              deduplicatedOutlines,
              input.segments.length,
              input.video.durationMs,
              input.guideLanguage,
            ),
            schemaName: 'video_digest_draft',
          },
          DigestDraftSchema,
          (candidate) => hasUsableLine(candidate.chapters, input.segments),
        );
      }
      assertNotAborted(signal);
      const digest = groundDigest(result.value, input.segments, {
        video: input.video,
        transcriptLanguage: input.transcriptLanguage,
        provider: input.provider,
        model: result.model,
        generatedAt: input.generatedAt ?? new Date().toISOString(),
      });
      if (identity && input.cache) await input.cache.put(identity, digest);
      assertNotAborted(signal);
      onProgress({ phase: 'complete', completed: 1, total: 1 });
      return digest;
    },
  };
}

export type DigestEngine = ReturnType<typeof createDigestEngine>;
