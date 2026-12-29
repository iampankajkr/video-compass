import { describe, expect, it } from 'vitest';
import automaticRolling from '../../tests/fixtures/captions/automatic-rolling.json3.json';
import manualJson from '../../tests/fixtures/captions/manual.json3.json';
import malformedXml from '../../tests/fixtures/captions/malformed.txt?raw';
import manualXml from '../../tests/fixtures/captions/manual.xml?raw';
import type { CaptionTrack } from '../domain/video';
import { hashTranscript } from './hashTranscript';
import { normalizeTranscript } from './normalizeTranscript';
import { parseJson3 } from './parseJson3';
import { parseTimedTextXml } from './parseTimedTextXml';
import { selectCaptionTrack } from './selectTrack';

const tracks: CaptionTrack[] = [
  {
    id: 'fr-manual',
    languageCode: 'fr',
    languageName: 'French',
    kind: 'manual',
    isTranslatable: true,
  },
  {
    id: 'en-auto',
    languageCode: 'en-US',
    languageName: 'English (auto-generated)',
    kind: 'automatic',
    isTranslatable: true,
  },
  {
    id: 'en-manual',
    languageCode: 'en-GB',
    languageName: 'English (United Kingdom)',
    kind: 'manual',
    isTranslatable: true,
  },
];

describe('caption track selection', () => {
  it('honors an explicit track override', () => {
    expect(selectCaptionTrack(tracks, 'en', 'en-auto').id).toBe('en-auto');
  });

  it('prefers an exact or base-language manual track before automatic captions', () => {
    expect(selectCaptionTrack(tracks, 'en-GB').id).toBe('en-manual');
    expect(selectCaptionTrack(tracks, 'en').id).toBe('en-manual');
    expect(selectCaptionTrack(tracks.slice(0, 2), 'en').id).toBe('en-auto');
  });

  it('falls back to the first manual track and rejects an empty list', () => {
    expect(selectCaptionTrack(tracks, 'de').id).toBe('fr-manual');
    expect(() => selectCaptionTrack([], 'en')).toThrow('No caption tracks');
  });
});

describe('caption parsing', () => {
  it('parses JSON3 segments, decodes entities, and drops empty text', () => {
    expect(parseJson3(JSON.stringify(manualJson))).toEqual([
      {
        id: '0-0',
        startMs: 0,
        durationMs: 1600,
        text: 'Language models use tokens & context.',
      },
      {
        id: '1800-1',
        startMs: 1800,
        durationMs: 2200,
        text: 'They predict the next token.',
      },
    ]);
  });

  it('parses timed-text XML and supplies a missing duration', () => {
    expect(parseTimedTextXml(manualXml)).toEqual([
      { id: '0-0', startMs: 0, durationMs: 1500, text: 'Tokens & context' },
      { id: '1750-1', startMs: 1750, durationMs: 0, text: 'Next-token prediction' },
    ]);
  });

  it('rejects malformed payloads and invalid numbers', () => {
    expect(() => parseJson3('{"events":"wrong"}')).toThrow();
    expect(() => parseTimedTextXml(malformedXml)).toThrow();
  });
});

describe('transcript normalization', () => {
  it('collapses adjacent rolling automatic captions', () => {
    const parsed = parseJson3(JSON.stringify(automaticRolling));

    expect(normalizeTranscript(parsed).map((segment) => segment.text)).toEqual([
      'Large language models predict',
      'the next token in a sequence.',
    ]);
  });

  it('preserves repeated speech after a meaningful pause and sorts timestamps', () => {
    const normalized = normalizeTranscript([
      { id: 'later', startMs: 5_000, durationMs: 500, text: 'Again' },
      { id: 'first', startMs: 0, durationMs: 500, text: 'Again' },
    ]);

    expect(normalized.map((segment) => segment.text)).toEqual(['Again', 'Again']);
    expect(normalized.map((segment) => segment.id)).toEqual(['0-0', '5000-1']);
  });

  it('merges only short adjacent fragments across a small gap', () => {
    const normalized = normalizeTranscript([
      { id: 'a', startMs: 0, durationMs: 200, text: 'A' },
      { id: 'b', startMs: 250, durationMs: 600, text: 'useful sentence.' },
      { id: 'c', startMs: 2_000, durationMs: 400, text: 'Separate.' },
    ]);

    expect(normalized).toMatchObject([
      { startMs: 0, durationMs: 850, text: 'A useful sentence.' },
      { startMs: 2_000, text: 'Separate.' },
    ]);
  });

  it('keeps music marks apart from the words that follow, and lines that are sung twice', () => {
    const rows = [
      { id: 'a', startMs: 0, durationMs: 20_000, text: '[Music]' },
      { id: 'b', startMs: 20_000, durationMs: 4_000, text: 'Oh yeah, we are home' },
      { id: 'c', startMs: 24_000, durationMs: 4_000, text: 'Oh yeah, we are home' },
      { id: 'd', startMs: 28_000, durationMs: 9_000, text: '♪' },
      { id: 'e', startMs: 37_000, durationMs: 4_000, text: 'Until the morning' },
    ];
    expect(normalizeTranscript(rows).map(({ startMs, text }) => [startMs, text])).toEqual(
      rows.map(({ startMs, text }) => [startMs, text]),
    );
  });
});

describe('transcript hashing', () => {
  it('is stable for the same public transcript data and changes with text', async () => {
    const base = {
      video: {
        videoId: 'abc123XYZ09',
        title: 'Fixture',
        url: 'https://www.youtube.com/watch?v=abc123XYZ09',
        durationMs: 5_000,
      },
      track: tracks[2]!,
      segments: [{ id: '0-0', startMs: 0, durationMs: 500, text: 'Hello' }],
    };

    const first = await hashTranscript(base);
    const second = await hashTranscript({ ...base });
    const changed = await hashTranscript({
      ...base,
      segments: [{ ...base.segments[0]!, text: 'Changed' }],
    });

    expect(first).toMatch(/^[a-f0-9]{64}$/);
    expect(second).toBe(first);
    expect(changed).not.toBe(first);
  });
});
