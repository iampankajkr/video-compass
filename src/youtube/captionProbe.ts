import { z } from 'zod';
import { AppErrorSchema, type AppError } from '../domain/errors';
import { CaptionTrackSourceSchema, VideoRefSchema } from '../domain/video';

export const CaptionProbeResultSchema = z.discriminatedUnion('ok', [
  z.object({
    ok: z.literal(true),
    video: VideoRefSchema,
    isMusic: z.boolean().default(false),
    tracks: z.array(CaptionTrackSourceSchema).min(1),
    defaultTrackId: z.string().min(1).nullable().default(null),
  }),
  z.object({ ok: z.literal(false), error: AppErrorSchema }),
]);

export type CaptionProbeResult = z.infer<typeof CaptionProbeResultSchema>;

export async function probeYouTubePage(videoId: string): Promise<CaptionProbeResult> {
  type UnknownRecord = Record<string, unknown>;
  type PageWindow = Window & {
    ytInitialPlayerResponse?: unknown;
    ytcfg?: { get?: (key: string) => unknown };
  };
  type PlayerElement = Element & { getPlayerResponse?: () => unknown };

  const fail = (
    code: AppError['code'],
    message: string,
    retryable = false,
  ): CaptionProbeResult => ({
    ok: false,
    error: { code, message, retryable },
  });
  const asRecord = (value: unknown): UnknownRecord | null =>
    typeof value === 'object' && value !== null ? (value as UnknownRecord) : null;
  const asText = (value: unknown): string | null =>
    typeof value === 'string' && value.trim() ? value.trim() : null;
  const extractName = (value: unknown): string | null => {
    const name = asRecord(value);
    if (!name) return null;
    const simpleText = asText(name.simpleText);
    if (simpleText) return simpleText;
    if (!Array.isArray(name.runs)) return null;
    const text = name.runs
      .map((run) => asText(asRecord(run)?.text))
      .filter((part): part is string => part !== null)
      .join(' ')
      .trim();
    return text || null;
  };
  const responseVideoId = (value: unknown): string | null => {
    const response = asRecord(value);
    const details = asRecord(response?.videoDetails);
    return asText(details?.videoId);
  };
  const sanitize = (value: unknown): CaptionProbeResult => {
    const response = asRecord(value);
    const details = asRecord(response?.videoDetails);
    if (!response || !details) {
      return fail('CAPTION_SCHEMA_CHANGED', 'YouTube returned an unsupported player response.');
    }
    if (asText(details.videoId) !== videoId) {
      return fail('VIDEO_CHANGED', 'The active YouTube video changed.', true);
    }

    const title = asText(details.title);
    const durationSeconds = Number(details.lengthSeconds);
    if (!title || !Number.isFinite(durationSeconds) || durationSeconds < 0) {
      return fail('CAPTION_SCHEMA_CHANGED', 'YouTube video metadata changed unexpectedly.');
    }

    // YouTube keeps this name in English whatever language its pages use.
    const microformat = asRecord(asRecord(response.microformat)?.playerMicroformatRenderer);
    const isMusic = asText(microformat?.category) === 'Music';

    if (!('captions' in response)) {
      if (isMusic) return fail('LYRICS_UNAVAILABLE', 'This song does not expose captions.');
      return fail('CAPTIONS_UNAVAILABLE', 'This video does not expose captions.');
    }
    const captions = asRecord(response.captions);
    const renderer = asRecord(captions?.playerCaptionsTracklistRenderer);
    if (!renderer || !Array.isArray(renderer.captionTracks)) {
      return fail('CAPTION_SCHEMA_CHANGED', 'YouTube changed its caption manifest format.');
    }

    const audioTracks = Array.isArray(renderer.audioTracks) ? renderer.audioTracks : [];
    const defaultAudioIndex = Number(renderer.defaultAudioTrackIndex ?? 0);
    const defaultIndex = asRecord(audioTracks[defaultAudioIndex])?.defaultCaptionTrackIndex;
    let defaultTrackId: string | null = null;

    const tracks = renderer.captionTracks.flatMap((rawTrack, index) => {
      const track = asRecord(rawTrack);
      const baseUrl = asText(track?.baseUrl);
      const languageCode = asText(track?.languageCode);
      const languageName = extractName(track?.name);
      if (!track || !baseUrl || !languageCode || !languageName) return [];
      try {
        if (new URL(baseUrl).protocol !== 'https:') return [];
      } catch {
        return [];
      }
      const id = asText(track.vssId) ?? `${languageCode}-${track.kind === 'asr' ? 'auto' : index}`;
      if (index === defaultIndex) defaultTrackId = id;
      return [
        {
          id,
          languageCode,
          languageName,
          kind: track.kind === 'asr' ? ('automatic' as const) : ('manual' as const),
          isTranslatable: track.isTranslatable === true,
          baseUrl,
        },
      ];
    });

    if (tracks.length === 0) {
      return fail('CAPTION_SCHEMA_CHANGED', 'YouTube returned no usable caption tracks.');
    }

    return {
      ok: true,
      video: {
        videoId,
        title,
        url: `https://www.youtube.com/watch?v=${videoId}`,
        durationMs: Math.round(durationSeconds * 1_000),
      },
      isMusic,
      tracks,
      defaultTrackId: tracks.length === 1 ? tracks[0]!.id : defaultTrackId,
    };
  };

  const page = window as PageWindow;
  const candidates: unknown[] = [];
  if (page.ytInitialPlayerResponse) candidates.push(page.ytInitialPlayerResponse);
  const player = document.querySelector<PlayerElement>('#movie_player');
  try {
    const playerResponse = player?.getPlayerResponse?.();
    if (playerResponse) candidates.push(playerResponse);
  } catch {
    // Continue to the same-origin InnerTube fallback.
  }

  const matchingResponse = candidates.find((candidate) => responseVideoId(candidate) === videoId);
  if (matchingResponse) return sanitize(matchingResponse);

  const getConfig = page.ytcfg?.get;
  const apiKey = getConfig?.('INNERTUBE_API_KEY');
  const context = getConfig?.('INNERTUBE_CONTEXT');
  if (typeof apiKey === 'string' && apiKey && asRecord(context)) {
    try {
      const response = await fetch(`/youtubei/v1/player?key=${encodeURIComponent(apiKey)}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ context, videoId }),
      });
      if (!response.ok) {
        return fail('CAPTION_REQUEST_REJECTED', 'YouTube rejected the caption request.', true);
      }
      return sanitize(await response.json());
    } catch {
      return fail('CAPTION_REQUEST_REJECTED', 'YouTube captions could not be requested.', true);
    }
  }

  if (candidates.some((candidate) => responseVideoId(candidate) !== null)) {
    return fail('VIDEO_CHANGED', 'The active YouTube video changed.', true);
  }
  return fail('CAPTIONS_UNAVAILABLE', 'This video does not expose captions.');
}
