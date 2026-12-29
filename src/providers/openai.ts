import type { z } from 'zod';
import { AppErrorSchema } from '../domain/errors';
import { invalidModelOutput, mapProviderError } from './providerErrors';
import { portableJsonSchema } from './portableSchema';
import { createIdleTimeout } from './timeout';
import type {
  ProviderAdapter,
  ProviderConnectionInput,
  StructuredGenerationInput,
} from './provider';

const OPENAI_BASE_URL = 'https://api.openai.com/v1';
const TIMEOUT_MS = 180_000;

async function request(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  try {
    const response = await fetchImpl(url, init);
    if (!response.ok) throw await mapProviderError('openai', response);
    return response;
  } catch (error) {
    if (AppErrorSchema.safeParse(error).success) throw error;
    throw await mapProviderError('openai', error);
  }
}

export function createOpenAIAdapter(
  fetchImpl: typeof fetch = fetch,
  timeoutMs = TIMEOUT_MS,
): ProviderAdapter {
  return {
    id: 'openai',
    async validateConnection(input: ProviderConnectionInput, signal?: AbortSignal) {
      await request(fetchImpl, `${OPENAI_BASE_URL}/models/${encodeURIComponent(input.model)}`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${input.apiKey}` },
        ...(signal ? { signal } : {}),
      });
      return { model: input.model };
    },
    async generateStructured<T>(
      input: StructuredGenerationInput,
      schema: z.ZodType<T>,
      signal?: AbortSignal,
    ) {
      const timeout = createIdleTimeout(timeoutMs, signal);
      try {
        const response = await request(fetchImpl, `${OPENAI_BASE_URL}/responses`, {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${input.apiKey}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            model: input.model,
            instructions: input.instructions,
            input: input.prompt,
            store: false,
            text: {
              format: {
                type: 'json_schema',
                name: input.schemaName,
                strict: true,
                schema: portableJsonSchema(schema),
              },
            },
          }),
          signal: timeout.signal,
        });
        try {
          const envelope = (await response.json()) as {
            output?: Array<{ content?: Array<{ type?: string; text?: unknown }> }>;
          };
          const text = envelope.output
            ?.flatMap((item) => item.content ?? [])
            .find((item) => item.type === 'output_text')?.text;
          if (typeof text !== 'string') throw new Error('Missing output text');
          return { value: schema.parse(JSON.parse(text)), model: input.model };
        } catch (error) {
          if (timeout.signal.aborted) throw await mapProviderError('openai', timeout.signal.reason);
          throw invalidModelOutput('openai', error);
        }
      } finally {
        timeout.stop();
      }
    },
  };
}
