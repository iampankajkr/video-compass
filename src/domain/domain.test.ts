import { describe, expect, it } from 'vitest';
import { VideoDigestSchema } from './digest';
import { PanelCommandSchema } from './messages';
import { CaptionTrackSourceSchema, CaptionTrackSchema, VideoRefSchema } from './video';

const video = {
  videoId: 'abc123XYZ09',
  title: 'Introduction to language models',
  url: 'https://www.youtube.com/watch?v=abc123XYZ09',
  durationMs: 600_000,
};

describe('domain contracts', () => {
  it('rejects a digest chapter without source segment IDs', () => {
    const invalidDigest = {
      video,
      transcriptLanguage: 'en',
      generatedAt: '2026-09-28T10:00:00.000Z',
      provider: 'openai',
      model: 'gpt-5.6-luna',
      summary: 'An introduction to language models.',
      keyIdeas: ['Tokens are model inputs.'],
      intendedAudience: 'Beginners',
      learningOutcomes: ['Explain next-token prediction.'],
      chapters: [
        {
          title: 'Tokens',
          startMs: 0,
          endMs: 60_000,
          summary: 'The speaker introduces tokens.',
          learningOutcome: 'Define a token.',
        },
      ],
    };

    expect(() => VideoDigestSchema.parse(invalidDigest)).toThrow();
  });

  it('keeps operation and video identity on generate commands', () => {
    const generateCommand = PanelCommandSchema.parse({
      type: 'GENERATE_DIGEST',
      videoId: 'abc123XYZ09',
      operationId: 'op-1',
      trackId: 'en-manual',
    });

    expect(generateCommand).toMatchObject({
      type: 'GENERATE_DIGEST',
      videoId: 'abc123XYZ09',
      operationId: 'op-1',
    });
  });

  it('keeps signed caption URLs out of public caption tracks', () => {
    const source = CaptionTrackSourceSchema.parse({
      id: 'en-manual',
      languageCode: 'en',
      languageName: 'English',
      kind: 'manual',
      isTranslatable: true,
      baseUrl: 'https://www.youtube.com/api/timedtext?signature=secret',
    });

    expect(CaptionTrackSchema.parse(source)).not.toHaveProperty('baseUrl');
  });

  it('rejects malformed externally sourced video metadata', () => {
    expect(() => VideoRefSchema.parse({ ...video, durationMs: -1 })).toThrow();
    expect(() => VideoRefSchema.parse({ ...video, url: 'javascript:alert(1)' })).toThrow();
  });
});
