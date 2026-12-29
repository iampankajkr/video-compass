import { z } from 'zod';

export const AppErrorCodeSchema = z.enum([
  'UNSUPPORTED_PAGE',
  'UNSUPPORTED_VIDEO_STATE',
  'CAPTIONS_UNAVAILABLE',
  'LYRICS_UNAVAILABLE',
  'NO_SPEECH',
  'NO_NEW_QUESTIONS',
  'CAPTIONS_DISABLED',
  'CAPTION_SCHEMA_CHANGED',
  'CAPTION_REQUEST_REJECTED',
  'PROVIDER_PERMISSION_MISSING',
  'KEY_MISSING',
  'KEY_INVALID',
  'MODEL_UNAVAILABLE',
  'PROVIDER_RATE_LIMITED',
  'PROVIDER_QUOTA_EXCEEDED',
  'PROVIDER_UNAVAILABLE',
  'PROVIDER_BAD_REQUEST',
  'PROVIDER_DECLINED',
  'PROVIDER_TIMEOUT',
  'NETWORK_ERROR',
  'TRANSCRIPT_TOO_LARGE',
  'INVALID_MODEL_OUTPUT',
  'OPERATION_CANCELLED',
  'VIDEO_CHANGED',
  'UNSUPPORTED_BROWSER',
  'INTERNAL_ERROR',
]);

export type AppErrorCode = z.infer<typeof AppErrorCodeSchema>;

export const AppErrorSchema = z.object({
  code: AppErrorCodeSchema,
  message: z.string().min(1).max(500),
  retryable: z.boolean(),
  requestId: z.string().min(1).max(200).optional(),
  /** What the provider reported, with anything key-like removed. Shown on request. */
  detail: z.string().min(1).max(400).optional(),
});

export type AppError = z.infer<typeof AppErrorSchema>;

export function appError(code: AppErrorCode, message: string, retryable = false): AppError {
  return { code, message, retryable };
}
