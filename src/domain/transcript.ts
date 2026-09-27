import { z } from 'zod';
import { CaptionTrackSchema, VideoRefSchema } from './video';

export const TranscriptSegmentSchema = z.object({
  id: z.string().min(1),
  startMs: z.number().finite().nonnegative(),
  durationMs: z.number().finite().nonnegative(),
  text: z.string().trim().min(1),
});

export type TranscriptSegment = z.infer<typeof TranscriptSegmentSchema>;

export const TranscriptDocumentSchema = z.object({
  video: VideoRefSchema,
  track: CaptionTrackSchema,
  segments: z.array(TranscriptSegmentSchema).min(1),
  hash: z.string().regex(/^[a-f0-9]{64}$/),
});

export type TranscriptDocument = z.infer<typeof TranscriptDocumentSchema>;
