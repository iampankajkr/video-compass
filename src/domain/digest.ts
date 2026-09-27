import { z } from 'zod';
import { VideoRefSchema } from './video';

export const ProviderIdSchema = z.enum(['openai', 'gemini']);
export type ProviderId = z.infer<typeof ProviderIdSchema>;

export const VideoChapterSchema = z
  .object({
    title: z.string().trim().min(1).max(160),
    startMs: z.number().finite().nonnegative(),
    endMs: z.number().finite().nonnegative(),
    summary: z.string().trim().min(1).max(2_000),
    learningOutcome: z.string().trim().min(1).max(500),
    sourceSegmentIds: z.array(z.string().min(1)).min(1),
  })
  .refine((chapter) => chapter.endMs >= chapter.startMs, {
    message: 'Chapter end must not precede its start',
    path: ['endMs'],
  });

export type VideoChapter = z.infer<typeof VideoChapterSchema>;

export const VideoDigestSchema = z.object({
  video: VideoRefSchema,
  transcriptLanguage: z.string().min(1).max(35),
  generatedAt: z.string().datetime(),
  provider: ProviderIdSchema,
  model: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(6_000),
  keyIdeas: z.array(z.string().trim().min(1).max(1_000)).min(1).max(20),
  intendedAudience: z.string().trim().min(1).max(1_000),
  learningOutcomes: z.array(z.string().trim().min(1).max(1_000)).min(1).max(20),
  chapters: z.array(VideoChapterSchema).min(1).max(100),
});

export type VideoDigest = z.infer<typeof VideoDigestSchema>;
