import type { TranscriptDocument } from '../domain/transcript';

type HashableTranscript = Omit<TranscriptDocument, 'hash'> | TranscriptDocument;

export async function hashTranscript(document: HashableTranscript): Promise<string> {
  const stable = JSON.stringify({
    videoId: document.video.videoId,
    durationMs: document.video.durationMs,
    track: {
      id: document.track.id,
      languageCode: document.track.languageCode,
      kind: document.track.kind,
    },
    segments: document.segments.map(({ id, startMs, durationMs, text }) => ({
      id,
      startMs,
      durationMs,
      text,
    })),
  });
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(stable));
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
