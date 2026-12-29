import { describe, expect, it, vi } from 'vitest';
import { fetchTranscript } from './fetchTranscript';

const track = {
  id: '.en',
  languageCode: 'en',
  languageName: 'English',
  kind: 'manual' as const,
  isTranslatable: true,
  baseUrl: 'https://www.youtube.com/api/timedtext?v=abc123DEF45',
};
const json3 = JSON.stringify({
  events: [{ tStartMs: 0, dDurationMs: 5_000, segs: [{ utf8: 'From the caption track.' }] }],
});
const panelSegments = [{ id: '0-0', startMs: 0, durationMs: 5_000, text: 'From the panel.' }];
const deps = (text: string, ok = true) => ({
  fetchText: vi.fn().mockResolvedValue({ ok, text }),
  readPanel: vi.fn().mockResolvedValue({ ok: true, segments: panelSegments }),
  isCurrentVideo: () => true,
});

describe('fetchTranscript', () => {
  it('uses the selected caption track when YouTube returns it', async () => {
    const dependencies = deps(json3);
    await expect(fetchTranscript(track, dependencies)).resolves.toMatchObject({
      ok: true,
      source: 'track',
      segments: [{ text: 'From the caption track.' }],
    });
    expect(dependencies.fetchText).toHaveBeenCalledWith(expect.stringContaining('fmt=json3'));
    expect(dependencies.readPanel).not.toHaveBeenCalled();
  });

  it.each([
    ['an empty 200 response', '', true],
    ['a rejected response', json3, false],
    ['an unknown format', '<html>', true],
  ])('falls back to the transcript panel after %s', async (_name, text, ok) => {
    await expect(fetchTranscript(track, deps(text, ok))).resolves.toMatchObject({
      ok: true,
      source: 'panel',
      segments: [{ text: 'From the panel.' }],
    });
  });

  it('keeps the time of every row in the transcript panel, however short', async () => {
    const segments = [
      { id: '0-0', startMs: 0, durationMs: 21_000, text: '[Music]' },
      { id: '21000-1', startMs: 21_000, durationMs: 2_000, text: 'Oh yeah' },
      { id: '23000-2', startMs: 23_000, durationMs: 5_000, text: 'Oh yeah' },
    ];
    const dependencies = {
      ...deps(''),
      readPanel: vi.fn().mockResolvedValue({ ok: true, segments }),
    };
    await expect(fetchTranscript(track, dependencies)).resolves.toEqual({
      ok: true,
      source: 'panel',
      segments,
    });
  });

  it.each([
    ['VIDEO_CHANGED', 'VIDEO_CHANGED'],
    ['NOT_OFFERED', 'CAPTIONS_UNAVAILABLE'],
    ['NOT_LOADED', 'CAPTION_REQUEST_REJECTED'],
  ])('reports the panel failure %s as %s', async (reason, code) => {
    const readPanel = vi.fn().mockResolvedValue({ ok: false, reason });
    await expect(fetchTranscript(track, { ...deps(''), readPanel })).resolves.toMatchObject({
      ok: false,
      error: { code },
    });
  });
});
