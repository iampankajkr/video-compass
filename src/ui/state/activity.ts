import { z } from 'zod';
import { VideoAnswerSchema, VideoQuizSchema } from '../../domain/digest';

/**
 * Questions and quizzes for one video. They live in Chrome's in-memory storage, so they survive
 * closing the panel or moving it to a window, and are gone when Chrome closes.
 */
export const ActivitySchema = z.object({
  chat: z.array(z.object({ id: z.string(), question: z.string(), answer: VideoAnswerSchema })),
  /** Every question asked so far, so a new quiz does not repeat them. */
  asked: z.array(z.string()).default([]),
  quiz: z
    .object({
      status: z.literal('ready'),
      quiz: VideoQuizSchema,
      answers: z.array(z.number().int().nonnegative()),
      position: z.number().int().nonnegative(),
    })
    .nullable(),
});

export type Activity = z.infer<typeof ActivitySchema>;

export const activityKey = (videoId: string) => `videoCompassActivity:${videoId}`;
