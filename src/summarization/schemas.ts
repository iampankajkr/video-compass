import { z } from 'zod';

export const DraftChapterSchema = z.object({
  title: z.string().trim().min(1).max(160),
  startSegmentId: z.string().min(1),
  endSegmentId: z.string().min(1),
  summary: z.string().trim().min(1).max(2_000),
  learningOutcome: z.string().trim().min(1).max(500),
  essential: z.boolean(),
});

export const DigestDraftSchema = z.object({
  summary: z.string().trim().min(1).max(6_000),
  keyIdeas: z.array(z.string().trim().min(1).max(1_000)).min(1).max(20),
  intendedAudience: z.string().trim().min(1).max(1_000),
  learningOutcomes: z.array(z.string().trim().min(1).max(1_000)).min(1).max(20),
  chapters: z.array(DraftChapterSchema).min(1).max(100),
  suggestedQuestions: z.array(z.string().trim().min(1).max(300)).max(5),
});

export type DigestDraft = z.infer<typeof DigestDraftSchema>;

export const ChunkOutlineSchema = z.object({
  points: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(160),
        segmentIds: z.array(z.string().min(1)).min(1),
        summary: z.string().trim().min(1).max(1_000),
      }),
    )
    .min(1),
});

export type ChunkOutline = z.infer<typeof ChunkOutlineSchema>;

export const AnswerDraftSchema = z.object({
  answer: z.string().trim().min(1).max(6_000),
  segmentIds: z.array(z.string().min(1)).max(8),
});

export type AnswerDraft = z.infer<typeof AnswerDraftSchema>;
