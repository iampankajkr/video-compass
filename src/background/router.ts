import { CaptionTrackSchema, CaptionTrackSourceSchema, type VideoRef } from '../domain/video';
import { AppErrorSchema, appError, type AppError } from '../domain/errors';
import { PanelCommandSchema, type PanelEvent, type PanelResponse } from '../domain/messages';
import { TranscriptSegmentSchema, type TranscriptSegment } from '../domain/transcript';
import { VideoDigestSchema, type ProviderId, type VideoDigest } from '../domain/digest';
import type { DigestCache, DigestCacheIdentity } from '../cache/digestCache';
import type { CaptionProbeResult } from '../youtube/captionProbe';
import { parseWatchVideoId } from '../youtube/parseVideoUrl';
import { PROMPT_VERSION } from '../summarization/prompts';
import { createOperationRegistry } from './operationRegistry';

type SettingsPort = {
  getPublicSettings(): Promise<{
    connection: { provider: ProviderId; model: string; remember: boolean } | null;
    captionLanguage: string;
  }>;
  getApiKey(): Promise<string | null>;
  saveConnection(input: {
    provider: ProviderId;
    model: string;
    apiKey: string;
    remember: boolean;
    validated: boolean;
  }): Promise<void>;
  setCaptionLanguage(language: string): Promise<void>;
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

export type RouterDependencies = {
  getActiveTab(): Promise<{ id: number; url?: string }>;
  probe(tabId: number, videoId: string): Promise<CaptionProbeResult>;
  sendToTab(tabId: number, message: unknown): Promise<unknown>;
  emit(event: PanelEvent): void | Promise<void>;
  settings: SettingsPort;
  hasProviderPermission(provider: ProviderId): Promise<boolean>;
  adapterFor(provider: ProviderId): AdapterPort;
  generateDigest(input: GenerateDigestRequest): Promise<VideoDigest>;
  cache: Pick<DigestCache, 'get' | 'put' | 'clearVideo' | 'clearAll'>;
  hash(input: {
    video: VideoRef;
    track: ReturnType<typeof CaptionTrackSchema.parse>;
    segments: TranscriptSegment[];
  }): Promise<string>;
};

function safeError(error: unknown): AppError {
  const parsed = AppErrorSchema.safeParse(error);
  return parsed.success
    ? parsed.data
    : appError('INTERNAL_ERROR', 'Video Compass could not complete the operation.', true);
}

export function createBackgroundRouter(deps: RouterDependencies) {
  const registry = createOperationRegistry();

  const activeVideo = async () => {
    const tab = await deps.getActiveTab();
    const videoId = tab.url ? parseWatchVideoId(tab.url) : null;
    if (!videoId) throw appError('UNSUPPORTED_PAGE', 'Open a YouTube watch page first.');
    return { tabId: tab.id, videoId };
  };

  const contextFor = async (tabId: number, videoId: string) => {
    const probe = await deps.probe(tabId, videoId);
    if (!probe.ok) throw probe.error;
    const tracks = probe.tracks.map((track) => CaptionTrackSchema.parse(track));
    return {
      video: probe.video,
      tracks,
      selectedTrackId: tracks[0]!.id,
    };
  };

  return {
    async handle(rawCommand: unknown): Promise<PanelResponse> {
      const parsed = PanelCommandSchema.safeParse(rawCommand);
      if (!parsed.success) {
        return { ok: false, error: appError('INTERNAL_ERROR', 'Invalid panel command.') };
      }
      const command = parsed.data;
      try {
        if (command.type === 'GET_VIDEO_CONTEXT') {
          const { tabId, videoId } = await activeVideo();
          return { ok: true, data: await contextFor(tabId, videoId) };
        }
        if (command.type === 'GET_SETTINGS') {
          return { ok: true, data: await deps.settings.getPublicSettings() };
        }
        if (command.type === 'SAVE_SETTINGS') {
          await deps.settings.setCaptionLanguage(command.captionLanguage);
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
          const { tabId, videoId } = await activeVideo();
          if (videoId !== command.videoId) throw appError('VIDEO_CHANGED', 'The video changed.');
          const result = await deps.sendToTab(tabId, {
            type: 'SEEK_CONTENT',
            videoId,
            seconds: command.seconds,
          });
          return { ok: true, data: result };
        }

        const { tabId, videoId } = await activeVideo();
        if (videoId !== command.videoId) throw appError('VIDEO_CHANGED', 'The video changed.');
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
          const fresh = await deps.probe(tabId, videoId);
          ensureCurrent();
          if (!fresh.ok) throw fresh.error;
          const source = fresh.tracks.find((candidate) => candidate.id === command.trackId);
          if (!source)
            throw appError('VIDEO_CHANGED', 'The selected caption track is stale.', true);
          const track = CaptionTrackSchema.parse(source);
          const transcriptResponse = await deps.sendToTab(tabId, {
            type: 'FETCH_TRANSCRIPT',
            videoId,
            track: CaptionTrackSourceSchema.parse(source),
          });
          ensureCurrent();
          const transcriptParsed = TranscriptSegmentSchema.array()
            .min(1)
            .safeParse(
              typeof transcriptResponse === 'object' && transcriptResponse !== null
                ? (transcriptResponse as { segments?: unknown }).segments
                : null,
            );
          if (!transcriptParsed.success) {
            throw appError('CAPTION_REQUEST_REJECTED', 'YouTube captions could not be read.', true);
          }
          await deps.emit({
            type: 'TRANSCRIPT_READY',
            tabId,
            videoId,
            operationId: operation.operationId,
            segments: transcriptParsed.data,
          });
          const transcriptHash = await deps.hash({
            video: fresh.video,
            track,
            segments: transcriptParsed.data,
          });
          ensureCurrent();
          const settings = await deps.settings.getPublicSettings();
          const connection = settings.connection;
          if (!connection) throw appError('KEY_MISSING', 'Connect an AI provider first.');
          if (!(await deps.hasProviderPermission(connection.provider))) {
            throw appError('PROVIDER_PERMISSION_MISSING', 'Provider access is not allowed.');
          }
          const apiKey = await deps.settings.getApiKey();
          if (!apiKey) throw appError('KEY_MISSING', 'The provider key is unavailable.');
          ensureCurrent();
          const identity: DigestCacheIdentity = {
            videoId,
            trackLanguage: track.languageCode,
            trackKind: track.kind,
            transcriptHash,
            provider: connection.provider,
            model: connection.model,
            promptVersion: PROMPT_VERSION,
          };
          const cached = await deps.cache.get(identity);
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
          const digest = VideoDigestSchema.parse(
            await deps.generateDigest({
              video: fresh.video,
              transcriptLanguage: track.languageCode,
              trackKind: track.kind,
              transcriptHash,
              segments: transcriptParsed.data,
              provider: connection.provider,
              model: connection.model,
              apiKey,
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
        const active = await deps.getActiveTab();
        if (active.id !== tabId) return;
        if (!videoId) {
          await deps.emit({ type: 'VIDEO_CONTEXT_UPDATED', tabId, context: null });
          return;
        }
        try {
          await deps.emit({
            type: 'VIDEO_CONTEXT_UPDATED',
            tabId,
            context: await contextFor(tabId, videoId),
          });
        } catch {
          await deps.emit({ type: 'VIDEO_CONTEXT_UPDATED', tabId, context: null });
        }
      }
    },

    cancelTab(tabId: number) {
      registry.cancelTab(tabId);
    },
  };
}
