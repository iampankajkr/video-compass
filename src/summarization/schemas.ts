import { z } from 'zod';
import { VideoKindSchema } from '../domain/digest';

// A model that writes slightly too much still wrote a usable guide, so extra text and items are cut
// off instead of failing the whole reply.
const text = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .transform((value) => value.slice(0, max).trim());

const atLeastOne = <T extends z.ZodType>(item: T, max: number) =>
  z
    .array(item)
    .min(1)
    .transform((items) => items.slice(0, max));

// The model points at transcript lines by number. Longer IDs invite it to make up plausible ones.
const line = z.number().int();

export const DraftChapterSchema = z.object({
  title: text(160),
  startLine: line,
  summary: text(2_000),
  essential: z.boolean(),
});

export const DigestDraftSchema = z.object({
  // First, so the model decides what the video is before it writes about it.
  kind: VideoKindSchema,
  summary: text(6_000),
  keyIdeas: atLeastOne(text(1_000), 20),
  intendedAudience: text(1_000),
  chapters: atLeastOne(DraftChapterSchema, 100),
  suggestedQuestions: z.array(text(300)).transform((items) => items.slice(0, 5)),
});

export type DigestDraft = z.infer<typeof DigestDraftSchema>;

export const ChunkOutlineSchema = z.object({
  points: z.array(z.object({ title: text(160), startLine: line, summary: text(1_000) })).min(1),
});

export type ChunkOutline = z.infer<typeof ChunkOutlineSchema>;

export const AnswerDraftSchema = z.object({
  answer: text(6_000),
  lines: z.array(line).transform((lines) => lines.slice(0, 8)),
});

export const QuizDraftSchema = z.object({
  questions: atLeastOne(
    z.object({
      question: text(400),
      answer: text(300),
      wrongAnswers: atLeastOne(text(300), 5),
      explanation: text(600),
      // Before the number, so the model finds the words first and then counts.
      evidence: z.string().trim(),
      line,
    }),
    10,
  ),
});

export type QuizDraft = z.infer<typeof QuizDraftSchema>;

export type AnswerDraft = z.infer<typeof AnswerDraftSchema>;
