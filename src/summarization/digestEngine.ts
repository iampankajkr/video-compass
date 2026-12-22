import type { z } from 'zod';
import type { DigestCache, DigestCacheIdentity } from '../cache/digestCache';
import type { ProviderId, VideoDigest } from '../domain/digest';
import type { TranscriptSegment } from '../domain/transcript';
import type { VideoRef } from '../domain/video';
import type { ProviderAdapter } from '../providers/provider';
import { invalidModelOutput } from '../providers/providerErrors';
import { planTranscriptChunks, type ChunkPlanOptions } from '../transcript/chunkTranscript';
import {
  PROMPT_VERSION,
  SYSTEM_INSTRUCTION,
  chunkOutlinePrompt,
  directDigestPrompt,
  reducePrompt,
} from './prompts';
import { ChunkOutlineSchema, DigestDraftSchema, type ChunkOutline } from './schemas';
import { groundDigest } from './timestampGrounding';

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

function hasGroundableChapters(
  draft: { chapters: Array<{ startSegmentId: string; endSegmentId: string }> },
  segments: TranscriptSegment[],
): boolean {
  const order = new Map(segments.map((segment, index) => [segment.id, index]));
  return draft.chapters.every((chapter) => {
    const start = order.get(chapter.startSegmentId);
    const end = order.get(chapter.endSegmentId);
    return start !== undefined && end !== undefined && start <= end;
  });
}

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

      const generateWithRepair = async <T>(
        request: Parameters<ProviderAdapter['generateStructured']>[0],
        schema: z.ZodType<T>,
        validate?: (value: T) => boolean,
      ): Promise<T> => {
        for (let attempt = 0; attempt < 2; attempt += 1) {
          try {
            const value = await input.adapter.generateStructured(
              {
                ...request,
                prompt:
                  attempt === 0
                    ? request.prompt
                    : `${request.prompt}\n<repair>Previous output was invalid. Return a corrected result matching the schema and allowed IDs.</repair>`,
              },
              schema,
              signal,
            );
            if (validate && !validate(value)) throw invalidModelOutput(input.provider);
            return value;
          } catch (error) {
            const isInvalid =
              typeof error === 'object' &&
              error !== null &&
              'code' in error &&
              error.code === 'INVALID_MODEL_OUTPUT';
            if (!isInvalid || attempt === 1) throw error;
          }
        }
        throw invalidModelOutput(input.provider);
      };

      const plan = planTranscriptChunks(input.segments, options);
      let draft;
      if (plan.mode === 'direct') {
        draft = await generateWithRepair(
          {
            apiKey: input.apiKey,
            model: input.model,
            instructions: SYSTEM_INSTRUCTION,
            prompt: directDigestPrompt(input.segments, input.guideLanguage),
            schemaName: 'video_digest_draft',
          },
          DigestDraftSchema,
          (candidate) => hasGroundableChapters(candidate, input.segments),
        );
      } else {
        const outlines: ChunkOutline[] = [];
        for (let offset = 0; offset < plan.chunks.length; offset += 2) {
          assertNotAborted(signal);
          const batch = plan.chunks.slice(offset, offset + 2);
          const results = await Promise.all(
            batch.map((chunk) =>
              generateWithRepair(
                {
                  apiKey: input.apiKey,
                  model: input.model,
                  instructions: SYSTEM_INSTRUCTION,
                  prompt: chunkOutlinePrompt(chunk.segments),
                  schemaName: 'transcript_chunk_outline',
                },
                ChunkOutlineSchema,
                (outline) => {
                  const allowed = new Set(chunk.segments.map(({ id }) => id));
                  return outline.points.every((point) =>
                    point.segmentIds.every((id) => allowed.has(id)),
                  );
                },
              ),
            ),
          );
          outlines.push(...results);
          onProgress({ phase: 'mapping', completed: outlines.length, total: plan.chunks.length });
        }
        assertNotAborted(signal);
        onProgress({ phase: 'reducing', completed: plan.chunks.length, total: plan.chunks.length });
        const seenPoints = new Set<string>();
        const deduplicatedOutlines = outlines.map((outline) => ({
          points: outline.points.filter((point) => {
            const key = `${point.title}|${point.summary}|${point.segmentIds.join(',')}`;
            if (seenPoints.has(key)) return false;
            seenPoints.add(key);
            return true;
          }),
        }));
        draft = await generateWithRepair(
          {
            apiKey: input.apiKey,
            model: input.model,
            instructions: SYSTEM_INSTRUCTION,
            prompt: reducePrompt(
              deduplicatedOutlines,
              input.segments.map(({ id }) => id),
              input.guideLanguage,
            ),
            schemaName: 'video_digest_draft',
          },
          DigestDraftSchema,
          (candidate) => hasGroundableChapters(candidate, input.segments),
        );
      }
      assertNotAborted(signal);
      const digest = groundDigest(draft, input.segments, {
        video: input.video,
        transcriptLanguage: input.transcriptLanguage,
        provider: input.provider,
        model: input.model,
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
