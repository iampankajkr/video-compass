import { z } from 'zod';
import {
  CaptionTrackSchema,
  CaptionTrackSourceSchema,
  type CaptionTrack,
  type VideoRef,
} from '../domain/video';
import { AppErrorSchema, appError, type AppError } from '../domain/errors';
import { PanelCommandSchema, type PanelEvent, type PanelResponse } from '../domain/messages';
import { hasSpeech } from '../transcript/hasSpeech';
import { selectCaptionTrack } from '../transcript/selectTrack';
import { TranscriptSegmentSchema, type TranscriptSegment } from '../domain/transcript';
import {
  VideoDigestSchema,
  type ProviderId,
  type VideoAnswer,
  type VideoQuiz,
  type VideoDigest,
} from '../domain/digest';
import type { DigestCache, DigestCacheIdentity } from '../cache/digestCache';
import type { CaptionProbeResult } from '../youtube/captionProbe';
import { parseWatchVideoId } from '../youtube/parseVideoUrl';
import { guideVersion } from '../summarization/digestEngine';
import type { AnsweredQuestion } from '../summarization/prompts';
import { createOperationRegistry } from './operationRegistry';

type SettingsPort = {
  getPublicSettings(): Promise<{
    connection: { provider: ProviderId; model: string; remember: boolean } | null;
    captionLanguage: string;
    guideLanguage: string;
  }>;
  getApiKey(): Promise<string | null>;
  saveConnection(input: {
    provider: ProviderId;
    model: string;
    apiKey: string;
    remember: boolean;
    validated: boolean;
  }): Promise<void>;
  savePreferences(preferences: {
    captionLanguage?: string | undefined;
    guideLanguage?: string | undefined;
    model?: string | undefined;
  }): Promise<void>;
  forgetConnection(): Promise<void>;
};

type AdapterPort = {
  validateConnection(
    input: { apiKey: string; model: string },
    signal?: AbortSignal,
  ): Promise<unknown>;
};

export type GenerateDigestRequest = {
  video: VideoRef;
  transcriptLanguage: string;
  guideLanguage: string;
  trackKind: 'manual' | 'automatic';
  transcriptHash: string;
  segments: TranscriptSegment[];
  provider: ProviderId;
  model: string;
  apiKey: string;
  adapter: unknown;
  signal: AbortSignal;
  onProgress: (progress: { phase: string; completed: number; total: number }) => void;
};

export type AnswerRequest = {
  segments: TranscriptSegment[];
  question: string;
  history: AnsweredQuestion[];
  model: string;
  apiKey: string;
  adapter: unknown;
};

export type QuizRequest = {
  segments: TranscriptSegment[];
  language: string;
  avoid: string[];
  model: string;
  apiKey: string;
  adapter: unknown;
};

export type RouterDependencies = {
  getActiveTab(windowId?: number): Promise<{ id: number; url?: string }>;
  openVideo(url: string, windowId?: number): Promise<void>;
  wait(milliseconds: number): Promise<void>;
  probe(tabId: number, videoId: string): Promise<CaptionProbeResult>;
  sendToTab(tabId: number, message: unknown): Promise<unknown>;
  emit(event: PanelEvent): void | Promise<void>;
  settings: SettingsPort;
  hasProviderPermission(provider: ProviderId): Promise<boolean>;
  adapterFor(provider: ProviderId): AdapterPort;
  generateDigest(input: GenerateDigestRequest): Promise<VideoDigest>;
  answerQuestion(input: AnswerRequest): Promise<VideoAnswer>;
  createQuiz(input: QuizRequest): Promise<VideoQuiz>;
  cache: Pick<DigestCache, 'get' | 'put' | 'list' | 'clearVideo' | 'clearAll'>;
  hash(input: {
    video: VideoRef;
    track: ReturnType<typeof CaptionTrackSchema.parse>;
    segments: TranscriptSegment[];
  }): Promise<string>;
};

const ContentFailureSchema = z.object({ ok: z.literal(false), error: AppErrorSchema });
const WindowSchema = z.object({ windowId: z.number().int().optional() });
const ContentTranscriptSchema = z.object({
  segments: TranscriptSegmentSchema.array().min(1),
  source: z.enum(['track', 'panel']).optional(),
});

function safeError(error: unknown): AppError {
  const parsed = AppErrorSchema.safeParse(error);
  return parsed.success
    ? parsed.data
    : appError('INTERNAL_ERROR', 'Video Compass could not complete the operation.', true);
}

function requireSpeech(segments: TranscriptSegment[]) {
  if (!hasSpeech(segments)) throw appError('NO_SPEECH', 'The captions contain no words.');
}

type LoadedTranscript = {
  video: VideoRef;
  track: CaptionTrack;
  segments: TranscriptSegment[];
};

const PROBE_ATTEMPTS = 20;
/** YouTube shares a new video's title before its captions, so "no captions" needs confirming. */
const CAPTION_CONFIRM_ATTEMPTS = 8;
const PROBE_RETRY_MS = 600;
const MAX_TRANSCRIPTS = 8;

function describePage(url: string | undefined): AppError {
  try {
    const { hostname, pathname } = new URL(url ?? '');
    if (hostname.endsWith('youtube.com')) {
      return pathname.startsWith('/shorts/')
        ? appError('UNSUPPORTED_VIDEO_STATE', 'Shorts are not supported.')
        : appError('UNSUPPORTED_PAGE', 'No video is open in this tab.');
    }
  } catch {
    // Chrome hides the address of pages this extension cannot access.
  }
  return appError('UNSUPPORTED_PAGE', 'This tab is not a YouTube video.');
}

export function createBackgroundRouter(deps: RouterDependencies) {
  const registry = createOperationRegistry();
  const transcripts = new Map<string, LoadedTranscript>();

  const activeVideo = async (windowId?: number) => {
    const tab = await deps.getActiveTab(windowId);
    const videoId = tab.url ? parseWatchVideoId(tab.url) : null;
    if (!videoId) throw describePage(tab.url);
    return { tabId: tab.id, videoId };
  };

  const requireVideo = async (expected: string, windowId?: number) => {
    const active = await activeVideo(windowId);
    if (active.videoId !== expected) throw appError('VIDEO_CHANGED', 'The video changed.', true);
    return active;
  };

  // The address changes before YouTube has loaded the new video, so early answers are retried.
  const probeWhenReady = async (tabId: number, videoId: string) => {
    for (let attempt = 1; ; attempt += 1) {
      const probe = await deps.probe(tabId, videoId);
      if (probe.ok) return probe;
      const limit = probe.error.retryable ? PROBE_ATTEMPTS : CAPTION_CONFIRM_ATTEMPTS;
      if (attempt >= limit) throw probe.error;
      await deps.wait(PROBE_RETRY_MS);
    }
  };

  const contextFor = async (tabId: number, videoId: string) => {
    const probe = await probeWhenReady(tabId, videoId);
    const tracks = probe.tracks.map((track) => CaptionTrackSchema.parse(track));
    const { captionLanguage } = await deps.settings.getPublicSettings();
    return {
      video: probe.video,
      isMusic: probe.isMusic,
      tracks,
      selectedTrackId: selectCaptionTrack(tracks, captionLanguage).id,
    };
  };

  const requireConnection = async () => {
    const { connection, guideLanguage } = await deps.settings.getPublicSettings();
    if (!connection) throw appError('KEY_MISSING', 'Connect an AI provider first.');
    if (!(await deps.hasProviderPermission(connection.provider))) {
      throw appError('PROVIDER_PERMISSION_MISSING', 'Provider access is not allowed.');
    }
    const apiKey = await deps.settings.getApiKey();
    if (!apiKey) throw appError('KEY_MISSING', 'Your API key was not kept. Connect again.');
    return { ...connection, apiKey, guideLanguage };
  };

  const loadTranscript = async (
    tabId: number,
    videoId: string,
    trackId: string,
  ): Promise<LoadedTranscript> => {
    const key = `${videoId}|${trackId}`;
    const known = transcripts.get(key);
    if (known) return known;

    const fresh = await probeWhenReady(tabId, videoId);
    const source = fresh.tracks.find((candidate) => candidate.id === trackId);
    if (!source) throw appError('VIDEO_CHANGED', 'The selected caption track is stale.', true);
    const response = await deps.sendToTab(tabId, {
      type: 'FETCH_TRANSCRIPT',
      videoId,
      track: CaptionTrackSourceSchema.parse(source),
      durationMs: fresh.video.durationMs,
    });
    const failure = ContentFailureSchema.safeParse(response);
    if (failure.success) throw failure.data.error;
    const parsed = ContentTranscriptSchema.safeParse(response);
    if (!parsed.success) {
      throw appError('CAPTION_REQUEST_REJECTED', 'YouTube captions could not be read.', true);
    }
    // The transcript panel only offers the video's default track, whichever was selected.
    const used =
      parsed.data.source === 'panel' && fresh.defaultTrackId
        ? (fresh.tracks.find((candidate) => candidate.id === fresh.defaultTrackId) ?? source)
        : source;
    const loaded = {
      video: fresh.video,
      track: CaptionTrackSchema.parse(used),
      segments: parsed.data.segments,
    };
    transcripts.set(key, loaded);
    transcripts.set(`${videoId}|${loaded.track.id}`, loaded);
    if (transcripts.size > MAX_TRANSCRIPTS) transcripts.delete(transcripts.keys().next().value!);
    return loaded;
  };

  return {
    async handle(rawCommand: unknown): Promise<PanelResponse> {
      const parsed = PanelCommandSchema.safeParse(rawCommand);
      if (!parsed.success) {
        return { ok: false, error: appError('INTERNAL_ERROR', 'Invalid panel command.') };
      }
      const command = parsed.data;
      // Each browser window has its own panel, so the panel says which window it belongs to.
      const windowId = WindowSchema.safeParse(rawCommand).data?.windowId;
      try {
        if (command.type === 'GET_VIDEO_CONTEXT') {
          const { tabId, videoId } = await activeVideo(windowId);
          return { ok: true, data: await contextFor(tabId, videoId) };
        }
        if (command.type === 'GET_SETTINGS') {
          const settings = await deps.settings.getPublicSettings();
          const hasKey = settings.connection !== null && (await deps.settings.getApiKey()) !== null;
          return { ok: true, data: { ...settings, hasKey } };
        }
        if (command.type === 'SAVE_SETTINGS') {
          await deps.settings.savePreferences(command);
          return { ok: true };
        }
        if (command.type === 'DISCONNECT_PROVIDER') {
          await deps.settings.forgetConnection();
          return { ok: true };
        }
        if (command.type === 'CONNECT_PROVIDER') {
          if (!(await deps.hasProviderPermission(command.provider))) {
            return {
              ok: false,
              error: appError(
                'PROVIDER_PERMISSION_MISSING',
                'Allow access to the selected provider, then connect again.',
              ),
            };
          }
          await deps
            .adapterFor(command.provider)
            .validateConnection({ apiKey: command.apiKey, model: command.model });
          await deps.settings.saveConnection({ ...command, validated: true });
          return { ok: true };
        }
        if (command.type === 'CANCEL_OPERATION') {
          registry.cancel(command.operationId);
          return { ok: true };
        }
        if (command.type === 'CLEAR_CACHE') {
          if (command.videoId) await deps.cache.clearVideo(command.videoId);
          else await deps.cache.clearAll();
          return { ok: true };
        }
        if (command.type === 'SEEK') {
          const { tabId, videoId } = await requireVideo(command.videoId, windowId);
          const result = await deps.sendToTab(tabId, {
            type: 'SEEK_CONTENT',
            videoId,
            seconds: command.seconds,
          });
          return { ok: true, data: result };
        }

        if (command.type === 'GET_PLAYBACK') {
          const { tabId, videoId } = await requireVideo(command.videoId, windowId);
          return {
            ok: true,
            data: await deps.sendToTab(tabId, { type: 'READ_PLAYBACK', videoId }),
          };
        }
        if (command.type === 'LIST_GUIDES') {
          return { ok: true, data: await deps.cache.list() };
        }
        if (command.type === 'GET_SAVED_GUIDE') {
          const saved = (await deps.cache.list()).find(
            (digest) => digest.video.videoId === command.videoId,
          );
          return { ok: true, data: saved ?? null };
        }
        if (command.type === 'OPEN_VIDEO') {
          await deps.openVideo(
            command.videoId
              ? `https://www.youtube.com/watch?v=${command.videoId}`
              : 'https://www.youtube.com/',
            windowId,
          );
          return { ok: true };
        }
        if (command.type === 'GET_TRANSCRIPT') {
          const { tabId, videoId } = await requireVideo(command.videoId, windowId);
          const { track, segments } = await loadTranscript(tabId, videoId, command.trackId);
          return { ok: true, data: { trackId: track.id, segments } };
        }
        if (command.type === 'ASK_VIDEO') {
          const { tabId, videoId } = await requireVideo(command.videoId, windowId);
          const connection = await requireConnection();
          const { track, segments } = await loadTranscript(tabId, videoId, command.trackId);
          requireSpeech(segments);
          const answer = await deps.answerQuestion({
            segments,
            question: command.question,
            history: command.history,
            model: connection.model,
            apiKey: connection.apiKey,
            adapter: deps.adapterFor(connection.provider),
          });
          return { ok: true, data: { ...answer, trackId: track.id } };
        }
        if (command.type === 'MAKE_QUIZ') {
          const { tabId, videoId } = await requireVideo(command.videoId, windowId);
          const connection = await requireConnection();
          const { segments } = await loadTranscript(tabId, videoId, command.trackId);
          requireSpeech(segments);
          const quiz = await deps.createQuiz({
            segments,
            language: connection.guideLanguage,
            avoid: command.avoid,
            model: connection.model,
            apiKey: connection.apiKey,
            adapter: deps.adapterFor(connection.provider),
          });
          return { ok: true, data: quiz };
        }

        const { tabId, videoId } = await requireVideo(command.videoId, windowId);
        const operation = registry.start(tabId, videoId, command.operationId);
        const ensureCurrent = () => {
          if (!registry.isCurrent(operation)) {
            throw appError('OPERATION_CANCELLED', 'The operation is no longer current.', true);
          }
        };
        try {
          await deps.emit({
            type: 'GENERATION_PROGRESS',
            tabId,
            videoId,
            operationId: operation.operationId,
            stage: 'captions',
            completed: 0,
            total: 1,
          });
          const connection = await requireConnection();
          const { video, track, segments } = await loadTranscript(tabId, videoId, command.trackId);
          ensureCurrent();
          await deps.emit({
            type: 'TRANSCRIPT_READY',
            tabId,
            videoId,
            operationId: operation.operationId,
            trackId: track.id,
            segments,
          });
          requireSpeech(segments);
          const transcriptHash = await deps.hash({ video, track, segments });
          ensureCurrent();
          const identity: DigestCacheIdentity = {
            videoId,
            trackLanguage: track.languageCode,
            trackKind: track.kind,
            transcriptHash,
            provider: connection.provider,
            model: connection.model,
            promptVersion: guideVersion(connection.guideLanguage),
          };
          const cached = command.force ? null : await deps.cache.get(identity);
          ensureCurrent();
          if (cached) {
            await deps.emit({
              type: 'DIGEST_READY',
              tabId,
              videoId,
              operationId: operation.operationId,
              digest: cached,
              cached: true,
            });
            return { ok: true };
          }
          await deps.emit({
            type: 'GENERATION_PROGRESS',
            tabId,
            videoId,
            operationId: operation.operationId,
            stage: 'analyzing',
            completed: 0,
            total: 1,
          });
          const digest = VideoDigestSchema.parse(
            await deps.generateDigest({
              video,
              guideLanguage: connection.guideLanguage,
              transcriptLanguage: track.languageCode,
              trackKind: track.kind,
              transcriptHash,
              segments,
              provider: connection.provider,
              model: connection.model,
              apiKey: connection.apiKey,
              adapter: deps.adapterFor(connection.provider),
              signal: operation.controller.signal,
              onProgress: (progress) => {
                if (!registry.isCurrent(operation)) return;
                void deps.emit({
                  type: 'GENERATION_PROGRESS',
                  tabId,
                  videoId,
                  operationId: operation.operationId,
                  stage: progress.phase === 'reducing' ? 'validating' : 'analyzing',
                  completed: progress.completed,
                  total: Math.max(1, progress.total),
                });
              },
            }),
          );
          ensureCurrent();
          await deps.cache.put(identity, digest);
          ensureCurrent();
          await deps.emit({
            type: 'DIGEST_READY',
            tabId,
            videoId,
            operationId: operation.operationId,
            digest,
            cached: false,
          });
          return { ok: true };
        } catch (error) {
          if (registry.isCurrent(operation)) {
            const mapped = safeError(error);
            await deps.emit({
              type: 'OPERATION_FAILED',
              tabId,
              videoId,
              operationId: operation.operationId,
              error: mapped,
            });
            return { ok: false, error: mapped };
          }
          return {
            ok: false,
            error: appError('OPERATION_CANCELLED', 'The operation was cancelled.'),
          };
        }
      } catch (error) {
        return { ok: false, error: safeError(error) };
      }
    },

    async handleContentMessage(message: unknown, tabId: number): Promise<void> {
      if (
        typeof message === 'object' &&
        message !== null &&
        'type' in message &&
        message.type === 'VIDEO_CHANGED'
      ) {
        const videoId =
          'videoId' in message && typeof message.videoId === 'string' ? message.videoId : null;
        registry.videoChanged(tabId, videoId);
        await deps.emit({ type: 'TAB_CHANGED', tabId });
      }
    },

    cancelTab(tabId: number) {
      registry.cancelTab(tabId);
    },
  };
}
