import type { VideoDigest } from '../../domain/digest';
import type { TranscriptSegment } from '../../domain/transcript';
import { chapterSpans } from './chapters';
import { formatTime } from './formatTime';

const escapeMarkdown = (text: string) => text.replace(/([\\`*_[\]<>])/g, '\\$1');

export function guideToMarkdown(digest: VideoDigest): string {
  const { video } = digest;
  const list = (items: string[]) => items.map((item) => `- ${escapeMarkdown(item)}`);
  return [
    `# ${escapeMarkdown(video.title)}`,
    '',
    video.url,
    '',
    escapeMarkdown(digest.summary),
    '',
    '## Key ideas',
    '',
    ...list(digest.keyIdeas),
    '',
    '## Chapters',
    '',
    ...chapterSpans(digest).map((chapter) => {
      const link = `${video.url}&t=${Math.floor(chapter.startMs / 1_000)}s`;
      const star = chapter.essential ? ' (essential)' : '';
      return `- [${formatTime(chapter.startMs)}](${link}) **${escapeMarkdown(chapter.title)}**${star}: ${escapeMarkdown(chapter.summary)}`;
    }),
    '',
    '## You will learn',
    '',
    ...list(digest.learningOutcomes),
    '',
  ].join('\n');
}

export function transcriptToText(segments: TranscriptSegment[]): string {
  return segments.map(({ startMs, text }) => `${formatTime(startMs)} ${text}`).join('\n');
}

export function guideFileName(title: string): string {
  const base = title
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
  return `${base || 'video-guide'}.md`;
}
