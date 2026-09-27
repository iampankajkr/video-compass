import type { CaptionTrack } from '../domain/video';

const baseLanguage = (languageCode: string) => languageCode.toLowerCase().split('-')[0];

export function selectCaptionTrack(
  tracks: CaptionTrack[],
  preferredLanguage: string,
  overrideTrackId?: string,
): CaptionTrack {
  if (tracks.length === 0) throw new Error('No caption tracks are available.');

  if (overrideTrackId) {
    const override = tracks.find((track) => track.id === overrideTrackId);
    if (override) return override;
  }

  const preferred = preferredLanguage.toLowerCase();
  const preferredBase = baseLanguage(preferred);
  const exact = (track: CaptionTrack) => track.languageCode.toLowerCase() === preferred;
  const base = (track: CaptionTrack) => baseLanguage(track.languageCode) === preferredBase;
  const manual = (track: CaptionTrack) => track.kind === 'manual';
  const automatic = (track: CaptionTrack) => track.kind === 'automatic';

  return (
    tracks.find((track) => exact(track) && manual(track)) ??
    tracks.find((track) => base(track) && manual(track)) ??
    tracks.find((track) => exact(track) && automatic(track)) ??
    tracks.find((track) => base(track) && automatic(track)) ??
    tracks.find(manual) ??
    tracks[0]!
  );
}
