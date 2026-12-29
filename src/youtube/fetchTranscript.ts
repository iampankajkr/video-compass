import { appError, type AppError } from '../domain/errors';
import type { TranscriptSegment } from '../domain/transcript';
import type { CaptionTrackSource } from '../domain/video';
import { normalizeTranscript } from '../transcript/normalizeTranscript';
import { parseJson3 } from '../transcript/parseJson3';
import type { TranscriptPanelResult } from './transcriptPanel';

export type TranscriptFetchResult =
  | { ok: true; source: 'track' | 'panel'; segments: TranscriptSegment[] }
  | { ok: false; error: AppError };

export type TranscriptFetchDependencies = {
  fetchText: (url: string) => Promise<{ ok: boolean; text: string }>;
  readPanel: () => Promise<TranscriptPanelResult>;
  isCurrentVideo: () => boolean;
};

const PANEL_ERRORS = {
  VIDEO_CHANGED: () => appError('VIDEO_CHANGED', 'The video changed.', true),
  NOT_OFFERED: () =>
    appError(
      'CAPTIONS_UNAVAILABLE',
      'YouTube does not offer a transcript for this video. If the page is still loading, try again.',
      true,
    ),
  NOT_LOADED: () =>
    appError(
      'CAPTION_REQUEST_REJECTED',
      'YouTube did not load the transcript for this video. Reload the page and try again.',
      true,
    ),
};

/**
 * YouTube commonly answers signed caption URLs with an empty 200 response. The selected track is
 * still tried first because it is exact; the transcript panel is the working fallback.
 */
export async function fetchTranscript(
  track: CaptionTrackSource,
  deps: TranscriptFetchDependencies,
): Promise<TranscriptFetchResult> {
  if (!deps.isCurrentVideo()) return { ok: false, error: PANEL_ERRORS.VIDEO_CHANGED() };

  try {
    const url = new URL(track.baseUrl);
    url.searchParams.set('fmt', 'json3');
    const response = await deps.fetchText(url.toString());
    if (response.ok && response.text.trim()) {
      const segments = normalizeTranscript(parseJson3(response.text));
      if (segments.length > 0) return { ok: true, source: 'track', segments };
    }
  } catch {
    // Fall through to the transcript panel.
  }

  const panel = await deps.readPanel();
  if (!panel.ok) return { ok: false, error: PANEL_ERRORS[panel.reason]() };
  // YouTube has already tidied these rows, and joining them would lose the time a line starts.
  return { ok: true, source: 'panel', segments: panel.segments };
}
