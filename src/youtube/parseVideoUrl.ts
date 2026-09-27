const YOUTUBE_VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;

export function parseWatchVideoId(value: string): string | null {
  try {
    const url = new URL(value);
    if (!['youtube.com', 'www.youtube.com'].includes(url.hostname) || url.pathname !== '/watch') {
      return null;
    }

    const videoId = url.searchParams.get('v');
    return videoId && YOUTUBE_VIDEO_ID.test(videoId) ? videoId : null;
  } catch {
    return null;
  }
}
