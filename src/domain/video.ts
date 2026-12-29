import { z } from 'zod';

const youtubeWatchUrl = z.url().refine((value) => {
  const url = new URL(value);
  return ['youtube.com', 'www.youtube.com'].includes(url.hostname) && url.pathname === '/watch';
}, 'Expected a YouTube watch URL');

export const VideoRefSchema = z.object({
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  title: z.string().trim().min(1).max(500),
  url: youtubeWatchUrl,
  durationMs: z.number().finite().nonnegative(),
});

export type VideoRef = z.infer<typeof VideoRefSchema>;

export const CaptionTrackSchema = z.object({
  id: z.string().trim().min(1).max(250),
  languageCode: z.string().trim().min(1).max(35),
  languageName: z.string().trim().min(1).max(120),
  kind: z.enum(['manual', 'automatic']),
  isTranslatable: z.boolean(),
});

export type CaptionTrack = z.infer<typeof CaptionTrackSchema>;

export const CaptionTrackSourceSchema = CaptionTrackSchema.extend({
  baseUrl: z.url().refine((value) => new URL(value).protocol === 'https:', 'Expected HTTPS'),
});

export type CaptionTrackSource = z.infer<typeof CaptionTrackSourceSchema>;

export const VideoContextSchema = z.object({
  video: VideoRefSchema,
  /** YouTube files this video under Music. */
  isMusic: z.boolean().default(false),
  tracks: z.array(CaptionTrackSchema).min(1),
  selectedTrackId: z.string().min(1),
});

export type VideoContext = z.infer<typeof VideoContextSchema>;
