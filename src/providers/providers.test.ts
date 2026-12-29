import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import malformed from '../../tests/fixtures/providers/malformed.json';
import openaiSuccess from '../../tests/fixtures/providers/openai-success.json';
import { DigestDraftSchema } from '../summarization/schemas';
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

/** A Gemini stream, cut at awkward places the way a network can. */
function stream(...parts: Array<{ text: string; thought?: boolean }>) {
  const bytes = new TextEncoder().encode(
    parts
      .map(
        (part) =>
          `data: ${JSON.stringify({ candidates: [{ content: { parts: [part] } }] })}\r\n\r\n`,
      )
      .join(''),
  );
  return new Response(
    new ReadableStream({
      start(controller) {
        for (let at = 0; at < bytes.length; at += 7) controller.enqueue(bytes.slice(at, at + 7));
        controller.close();
      },
    }),
  );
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
      model: 'chosen-model',
      value: {
        summary: 'A grounded overview',
        ideas: ['One'],
      },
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
      .mockResolvedValueOnce(
        stream(
          { text: 'Considering…', thought: true },
          { text: '{"summary":"A grounded' },
          { text: ' overview","ideas":["One"]}' },
        ),
      );
    const adapter = createGeminiAdapter(fetchImpl);
    const signal = new AbortController().signal;

    await expect(
      adapter.validateConnection({ apiKey: generation.apiKey, model: generation.model }, signal),
    ).resolves.toEqual({ model: 'chosen-model' });
    await expect(adapter.generateStructured(generation, ResultSchema, signal)).resolves.toEqual({
      model: 'chosen-model',
      value: {
        summary: 'A grounded overview',
        ideas: ['One'],
      },
    });

    expect(fetchImpl.mock.calls[0]?.[0]).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/chosen-model',
    );
    const [url, init] = fetchImpl.mock.calls[1] ?? [];
    expect(url).toBe(
      'https://generativelanguage.googleapis.com/v1beta/models/chosen-model:streamGenerateContent?alt=sse',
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

it('gives up on OpenAI after its time limit and closes every object in the schema', async () => {
  const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
    (_url, init) =>
      new Promise((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
      }),
  );
  await expect(
    createOpenAIAdapter(fetchImpl, 20).generateStructured(generation, DigestDraftSchema),
  ).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT' });
  const { schema } = JSON.parse(String(fetchImpl.mock.calls[0]?.[1]?.body)).text.format;
  expect(schema.additionalProperties).toBe(false);
  expect(schema.properties.chapters.items.additionalProperties).toBe(false);
  expect(schema.required).toContain('suggestedQuestions');
});

describe('Gemini replies', () => {
  const badRequest = () =>
    jsonResponse({ error: { status: 'INVALID_ARGUMENT', message: 'Schema too complex' } }, 400);
  const good = () => stream({ text: '{"summary":"S","ideas":[]}' });
  const configOf = (fetchImpl: ReturnType<typeof vi.fn<typeof fetch>>, call: number) =>
    JSON.parse(String(fetchImpl.mock.calls[call]?.[1]?.body)).generationConfig;

  it('describes the schema in the prompt when Gemini refuses to enforce it', async () => {
    const fetchImpl = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(badRequest())
      .mockResolvedValueOnce(good());
    await expect(
      createGeminiAdapter(fetchImpl).generateStructured(generation, ResultSchema),
    ).resolves.toMatchObject({ value: { summary: 'S', ideas: [] } });
    expect(configOf(fetchImpl, 1)).toEqual({ responseMimeType: 'application/json' });
    expect(String(fetchImpl.mock.calls[1]?.[1]?.body)).toContain('<output-schema>');
  });

  it('retries when Gemini has a server error, then reports it if that keeps happening', async () => {
    const busy = () =>
      jsonResponse({ error: { status: 'UNAVAILABLE', message: 'The model is overloaded.' } }, 503);
    const options = { retryDelaysMs: [1, 1, 1] };
    const recovers = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(busy())
      .mockResolvedValueOnce(good());
    await expect(
      createGeminiAdapter(recovers, options).generateStructured(generation, ResultSchema),
    ).resolves.toMatchObject({ value: { summary: 'S', ideas: [] } });
    const modelsTried = recovers.mock.calls.map(
      ([url]) => /models\/([^:]+)/.exec(String(url))?.[1],
    );
    expect(modelsTried).toEqual(['chosen-model', 'gemini-3.5-flash-lite', 'chosen-model']);

    const down = vi.fn<typeof fetch>().mockImplementation(async () => busy());
    await expect(
      createGeminiAdapter(down, options).generateStructured(generation, ResultSchema),
    ).rejects.toMatchObject({
      code: 'PROVIDER_UNAVAILABLE',
      detail: 'Gemini 503 UNAVAILABLE: The model is overloaded.',
    });
    expect(down).toHaveBeenCalledTimes(4);
  });

  it('uses the other model when the chosen one is out of free requests, and says which', async () => {
    const used = () => jsonResponse({ error: { status: 'RESOURCE_EXHAUSTED' } }, 429);
    const options = { retryDelaysMs: [1, 1, 1] };
    const generate = (fetchImpl: typeof fetch) =>
      createGeminiAdapter(fetchImpl, options).generateStructured(
        { ...generation, model: 'gemini-3.8-flash' },
        ResultSchema,
      );
    const recovers = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(used())
      .mockResolvedValueOnce(good());
    await expect(generate(recovers)).resolves.toMatchObject({ model: 'gemini-3.5-flash-lite' });

    const exhausted = vi.fn<typeof fetch>().mockImplementation(async () => used());
    await expect(generate(exhausted)).rejects.toMatchObject({ code: 'PROVIDER_QUOTA_EXCEEDED' });
    expect(exhausted).toHaveBeenCalledTimes(2);
  });

  it('stops retrying when the viewer cancels', async () => {
    const controller = new AbortController();
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => {
      setTimeout(() => controller.abort(), 5);
      return jsonResponse({}, 503);
    });
    await expect(
      createGeminiAdapter(fetchImpl, { retryDelaysMs: [5_000] }).generateStructured(
        generation,
        ResultSchema,
        controller.signal,
      ),
    ).rejects.toMatchObject({ code: 'OPERATION_CANCELLED' });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('lowers thinking only for models that support it', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(async () => good());
    const adapter = createGeminiAdapter(fetchImpl);
    await adapter.generateStructured({ ...generation, model: 'gemini-3.8-flash' }, ResultSchema);
    await adapter.generateStructured({ ...generation, model: 'gemini-2.5-flash' }, ResultSchema);
    expect(configOf(fetchImpl, 0).thinkingConfig).toEqual({ thinkingLevel: 'low' });
    expect(configOf(fetchImpl, 1)).not.toHaveProperty('thinkingConfig');
  });

  it('gives up on a silent connection instead of waiting forever', async () => {
    const fetchImpl = vi.fn<typeof fetch>().mockImplementation(
      (_url, init) =>
        new Promise((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => reject(init.signal?.reason));
        }),
    );
    await expect(
      createGeminiAdapter(fetchImpl, {
        replyLimitsMs: [20],
        retryDelaysMs: [1],
      }).generateStructured(generation, ResultSchema),
    ).rejects.toMatchObject({ code: 'PROVIDER_TIMEOUT', retryable: true });
  });

  it('says when Gemini declines, and keeps key-like text out of details', async () => {
    const blocked = new Response('data: {"promptFeedback":{"blockReason":"SAFETY"}}\n\n');
    await expect(
      createGeminiAdapter(vi.fn<typeof fetch>().mockResolvedValue(blocked)).generateStructured(
        generation,
        ResultSchema,
      ),
    ).rejects.toMatchObject({ code: 'PROVIDER_DECLINED' });

    const leaky = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse({ error: { message: `Bad key ${'k'.repeat(39)}` } }, 403));
    await expect(createGeminiAdapter(leaky).validateConnection(generation)).rejects.toMatchObject({
      detail: 'Gemini 403 Bad key [removed]',
    });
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
      code: 'PROVIDER_BAD_REQUEST',
      detail: 'Gemini 400 Bad schema',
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

    const badSchema = vi
      .fn<typeof fetch>()
      .mockResolvedValue(stream({ text: '{"summary":9,"ideas":[]}' }));
    await expect(
      createGeminiAdapter(badSchema).generateStructured(generation, ResultSchema),
    ).rejects.toMatchObject({ code: 'INVALID_MODEL_OUTPUT' });
  });
});
