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
    sourceSegmentIds: z.array(z.string().min(1)).min(1),
    // Defaults keep guides saved by earlier versions readable.
    essential: z.boolean().default(false),
  })
  .refine((chapter) => chapter.endMs >= chapter.startMs, {
    message: 'Chapter end must not precede its start',
    path: ['endMs'],
  });

export type VideoChapter = z.infer<typeof VideoChapterSchema>;

/** What sort of video it is. A song or a film should not be presented as a lesson. */
export const VideoKindSchema = z.enum(['lesson', 'song', 'other']);

export const VideoDigestSchema = z.object({
  video: VideoRefSchema,
  transcriptLanguage: z.string().min(1).max(35),
  generatedAt: z.string().datetime(),
  provider: ProviderIdSchema,
  model: z.string().trim().min(1).max(200),
  summary: z.string().trim().min(1).max(6_000),
  keyIdeas: z.array(z.string().trim().min(1).max(1_000)).min(1).max(20),
  intendedAudience: z.string().trim().min(1).max(1_000),
  chapters: z.array(VideoChapterSchema).min(1).max(100),
  suggestedQuestions: z.array(z.string().trim().min(1).max(300)).max(5).default([]),
  kind: VideoKindSchema.default('lesson'),
});

export type VideoDigest = z.infer<typeof VideoDigestSchema>;

export const VideoAnswerSchema = z.object({
  answer: z.string().trim().min(1).max(6_000),
  citations: z.array(z.object({ startMs: z.number().nonnegative(), text: z.string() })),
});

export type VideoAnswer = z.infer<typeof VideoAnswerSchema>;

export const VideoQuizSchema = z.object({
  questions: z
    .array(
      z.object({
        question: z.string().min(1),
        options: z.array(z.string().min(1)).min(3).max(4),
        correct: z.number().int().nonnegative(),
        explanation: z.string().min(1),
        startMs: z.number().nonnegative().nullable(),
      }),
    )
    .min(1),
});

export type VideoQuiz = z.infer<typeof VideoQuizSchema>;
