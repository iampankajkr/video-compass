import { z } from 'zod';
import { VideoDigestSchema } from './digest';
import { AppErrorSchema } from './errors';
import { TranscriptSegmentSchema } from './transcript';

/** How many earlier quiz questions are remembered for a video. */
export const MAX_ASKED_QUESTIONS = 40;

const identity = {
  videoId: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
};

export const PanelCommandSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('GET_VIDEO_CONTEXT') }),
  z.object({
    type: z.literal('CONNECT_PROVIDER'),
    provider: z.enum(['openai', 'gemini']),
    model: z.string().trim().min(1).max(200),
    apiKey: z.string().min(1),
    remember: z.boolean(),
  }),
  z.object({
    type: z.literal('GENERATE_DIGEST'),
    ...identity,
    operationId: z.string().min(1),
    trackId: z.string().min(1),
    force: z.boolean().default(false),
  }),
  z.object({ type: z.literal('GET_TRANSCRIPT'), ...identity, trackId: z.string().min(1) }),
  z.object({
    type: z.literal('ASK_VIDEO'),
    ...identity,
    trackId: z.string().min(1),
    question: z.string().trim().min(1).max(1_000),
    history: z
      .array(z.object({ question: z.string().max(1_000), answer: z.string().max(6_000) }))
      .max(6)
      .default([]),
  }),
  z.object({
    type: z.literal('MAKE_QUIZ'),
    ...identity,
    trackId: z.string().min(1),
    avoid: z.array(z.string().max(400)).max(MAX_ASKED_QUESTIONS).default([]),
  }),
  z.object({ type: z.literal('GET_PLAYBACK'), ...identity }),
  z.object({ type: z.literal('GET_SAVED_GUIDE'), ...identity }),
  z.object({ type: z.literal('LIST_GUIDES') }),
  z.object({ type: z.literal('OPEN_VIDEO'), videoId: identity.videoId.nullable() }),
  z.object({ type: z.literal('CANCEL_OPERATION'), operationId: z.string().min(1) }),
  z.object({
    type: z.literal('SEEK'),
    ...identity,
    seconds: z.number().finite().nonnegative(),
  }),
  z.object({ type: z.literal('GET_SETTINGS') }),
  z.object({
    type: z.literal('SAVE_SETTINGS'),
    captionLanguage: z.string().trim().min(1).max(35).optional(),
    guideLanguage: z.string().trim().min(1).max(60).optional(),
    model: z.string().trim().min(1).max(200).optional(),
  }),
  z.object({ type: z.literal('DISCONNECT_PROVIDER') }),
  z.object({ type: z.literal('CLEAR_CACHE'), videoId: z.string().optional() }),
]);

export type PanelCommand = z.infer<typeof PanelCommandSchema>;

export const PanelResponseSchema = z.discriminatedUnion('ok', [
  z.object({ ok: z.literal(true), data: z.unknown().optional() }),
  z.object({ ok: z.literal(false), error: AppErrorSchema }),
]);

export type PanelResponse = z.infer<typeof PanelResponseSchema>;

export const PanelEventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('TAB_CHANGED'), tabId: z.number().int().nonnegative() }),
  z.object({
    type: z.literal('TRANSCRIPT_READY'),
    tabId: z.number().int().nonnegative(),
    ...identity,
    operationId: z.string().min(1),
    trackId: z.string().min(1),
    segments: z.array(TranscriptSegmentSchema),
  }),
  z.object({
    type: z.literal('GENERATION_PROGRESS'),
    tabId: z.number().int().nonnegative(),
    ...identity,
    operationId: z.string().min(1),
    stage: z.enum(['captions', 'preparing', 'analyzing', 'validating']),
    completed: z.number().int().nonnegative(),
    total: z.number().int().positive(),
  }),
  z.object({
    type: z.literal('DIGEST_READY'),
    tabId: z.number().int().nonnegative(),
    ...identity,
    operationId: z.string().min(1),
    digest: VideoDigestSchema,
    cached: z.boolean(),
  }),
  z.object({
    type: z.literal('OPERATION_FAILED'),
    tabId: z.number().int().nonnegative(),
    ...identity,
    operationId: z.string().min(1),
    error: AppErrorSchema,
  }),
]);

export type PanelEvent = z.infer<typeof PanelEventSchema>;
