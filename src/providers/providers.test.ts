import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import geminiSuccess from '../../tests/fixtures/providers/gemini-success.json';
import malformed from '../../tests/fixtures/providers/malformed.json';
import openaiSuccess from '../../tests/fixtures/providers/openai-success.json';
import { createGeminiAdapter } from './gemini';
import { createOpenAIAdapter } from './openai';
import { portableJsonSchema } from './portableSchema';

const ResultSchema = z.object({
  summary: z.string(),
  ideas: z.array(z.string()),
});

const generation = {
  apiKey: 'secret-key-value',
  model: 'chosen-model',
  instructions: 'Return only a grounded result.',
  prompt: 'Transcript with segment identifiers.',
  schemaName: 'video_digest',
};

function jsonResponse(body: unknown, status = 200, headers?: HeadersInit) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', ...headers },
  });
}

describe('OpenAI provider adapter', () => {
  it('validates through model metadata and generates strict structured output', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ id: 'chosen-model' }))
      .mockResolvedValueOnce(jsonResponse(openaiSuccess));
    const adapter = createOpenAIAdapter(fetchImpl);
    const signal = new AbortController().signal;

    await expect(
      adapter.validateConnection({ apiKey: generation.apiKey, model: generation.model }, signal),
    ).resolves.toEqual({ model: 'chosen-model' });
    await expect(adapter.generateStructured(generation, ResultSchema, signal)).resolves.toEqual({
      summary: 'A grounded overview',
      ideas: ['One'],
    });

    expect(fetchImpl.mock.calls[0]?.[0]).toBe('https://api.openai.com/v1/models/chosen-model');
    expect(fetchImpl.mock.calls[0]?.[1]).toMatchObject({
      method: 'GET',
      headers: { Authorization: 'Bearer secret-key-value' },
      signal,
    });
    const [url, init] = fetchImpl.mock.calls[1] ?? [];
    expect(url).toBe('https://api.openai.com/v1/responses');
    expect(String(url)).not.toContain(generation.apiKey);
    expect(init).toMatchObject({
      method: 'POST',
      headers: {
        Authorization: 'Bearer secret-key-value',
        'Content-Type': 'application/json',
      },
      signal,
    });
    const body = JSON.parse(String(init?.body));
    expect(body).toMatchObject({
      model: 'chosen-model',
      instructions: generation.instructions,
      input: generation.prompt,
      store: false,
      text: {
        format: {
          type: 'json_schema',
          name: 'video_digest',
          strict: true,
          schema: { type: 'object' },
        },
      },
    });
    expect(body).not.toHaveProperty('tools');
  });
});

describe('Gemini provider adapter', () => {
  it('keeps the key in a header and uses response JSON Schema', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(jsonResponse({ name: 'models/chosen-model' }))
      .mockResolvedValueOnce(jsonResponse(geminiSuccess));
    const adapter = createGeminiAdapter(fetchImpl);
    const signal = new AbortController().signal;

    await expect(
      adapter.validateConnection({ apiKey: generation.apiKey, model: generation.model }, signal),
    ).resolves.toEqual({ model: 'chosen-model' });
    await expect(adapter.generateStructured(generation, ResultSchema, signal)).resolves.toEqual({
      summary: 'A grounded overview',
      ideas: ['One'],
    });

    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/chosen-model',
    );
    const [url, init] = fetchImpl.mock.calls[1] ?? [];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/chosen-model:generateContent',
    );
    expect(String(url)).not.toContain(generation.apiKey);
    expect(init).toMatchObject({
      method: 'POST',
      headers: {
        'x-goog-api-key': 'secret-key-value',
        'Content-Type': 'application/json',
      },
      signal,
    });
    const body = JSON.parse(String(init?.body));
    expect(body.generationConfig).toMatchObject({
      responseMimeType: 'application/json',
      responseJsonSchema: { type: 'object' },
    });
    expect(body).not.toHaveProperty('tools');
  });
});

describe('provider error handling', () => {
  it.each([
    [401, 'KEY_INVALID'],
    [403, 'KEY_INVALID'],
    [429, 'PROVIDER_RATE_LIMITED'],
    [500, 'PROVIDER_UNAVAILABLE'],
  ] as const)('maps HTTP %s without leaking response bodies', async (status, code) => {
    const fetchImpl = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({ error: { message: 'sensitive vendor detail secret-key-value' } }, status, {
        'x-request-id': 'req_safe',
      }),
    );

    await expect(
      createOpenAIAdapter(fetchImpl).validateConnection(generation),
    ).rejects.toMatchObject({ code, requestId: 'req_safe' });
    await expect(
      createOpenAIAdapter(fetchImpl).validateConnection(generation),
    ).rejects.not.toMatchObject({ message: expect.stringContaining('sensitive') });
  });

  it('tells a bad key from a bad request, and a missing model from both', async () => {
    const respond = (body: unknown, status: number) =>
      createGeminiAdapter(
        vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(body, status)),
      ).validateConnection(generation);
    await expect(
      respond({ error: { details: [{ reason: 'API_KEY_INVALID' }] } }, 400),
    ).rejects.toMatchObject({ code: 'KEY_INVALID' });
    await expect(respond({ error: { message: 'Bad schema' } }, 400)).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
    });
    await expect(respond({}, 404)).rejects.toMatchObject({ code: 'MODEL_UNAVAILABLE' });
    await expect(respond({ error: { status: 'RESOURCE_EXHAUSTED' } }, 429)).rejects.toMatchObject({
      code: 'PROVIDER_QUOTA_EXCEEDED',
      retryable: true,
    });
  });

  it('sends only widely supported schema keywords', () => {
    const schema = z.object({ title: z.string().min(1).max(5), pattern: z.string() });
    expect(portableJsonSchema(schema)).toEqual({
      type: 'object',
      properties: { title: { type: 'string' }, pattern: { type: 'string' } },
      required: ['title', 'pattern'],
      additionalProperties: false,
    });
  });

  it('distinguishes exhausted quota from transient rate limiting', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ error: { code: 'insufficient_quota' } }, 429));
    await expect(
      createOpenAIAdapter(fetchImpl).validateConnection(generation),
    ).rejects.toMatchObject({ code: 'PROVIDER_QUOTA_EXCEEDED', retryable: false });
  });

  it('maps network, abort, malformed JSON, and schema failures to safe app errors', async () => {
    const network = vi.fn<typeof fetch>().mockRejectedValue(new TypeError('secret network detail'));
    await expect(createGeminiAdapter(network).validateConnection(generation)).rejects.toMatchObject(
      {
        code: 'NETWORK_ERROR',
      },
    );

    const abort = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new DOMException('The operation was aborted', 'AbortError'));
    await expect(createOpenAIAdapter(abort).validateConnection(generation)).rejects.toMatchObject({
      code: 'OPERATION_CANCELLED',
    });

    const badEnvelope = vi.fn<typeof fetch>().mockResolvedValue(jsonResponse(malformed));
    await expect(
      createGeminiAdapter(badEnvelope).generateStructured(generation, ResultSchema),
    ).rejects.toMatchObject({ code: 'INVALID_MODEL_OUTPUT' });

    const badSchema = vi.fn<typeof fetch>().mockResolvedValue(
      jsonResponse({
        candidates: [{ content: { parts: [{ text: '{"summary":9,"ideas":[]}' }] } }],
      }),
    );
    await expect(
      createGeminiAdapter(badSchema).generateStructured(generation, ResultSchema),
    ).rejects.toMatchObject({ code: 'INVALID_MODEL_OUTPUT' });
  });
});
