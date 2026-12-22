import type { z } from 'zod';
import { AppErrorSchema } from '../domain/errors';
import { invalidModelOutput, mapProviderError } from './providerErrors';
import { portableJsonSchema } from './portableSchema';
import type {
  ProviderAdapter,
  ProviderConnectionInput,
  StructuredGenerationInput,
} from './provider';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';

async function request(fetchImpl: typeof fetch, url: string, init: RequestInit): Promise<Response> {
  try {
    const response = await fetchImpl(url, init);
    if (!response.ok) throw await mapProviderError('gemini', response);
    return response;
  } catch (error) {
    if (AppErrorSchema.safeParse(error).success) throw error;
    throw await mapProviderError('gemini', error);
  }
}

export function createGeminiAdapter(fetchImpl: typeof fetch = fetch): ProviderAdapter {
  return {
    id: 'gemini',
    async validateConnection(input: ProviderConnectionInput, signal?: AbortSignal) {
      await request(fetchImpl, `${GEMINI_BASE_URL}/models/${encodeURIComponent(input.model)}`, {
        method: 'GET',
        headers: { 'x-goog-api-key': input.apiKey },
        ...(signal ? { signal } : {}),
      });
      return { model: input.model };
    },
    async generateStructured<T>(
      input: StructuredGenerationInput,
      schema: z.ZodType<T>,
      signal?: AbortSignal,
    ) {
      const response = await request(
        fetchImpl,
        `${GEMINI_BASE_URL}/models/${encodeURIComponent(input.model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'x-goog-api-key': input.apiKey,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: input.instructions }] },
            contents: [{ role: 'user', parts: [{ text: input.prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              responseJsonSchema: portableJsonSchema(schema),
            },
          }),
          ...(signal ? { signal } : {}),
        },
      );
      try {
        const envelope = (await response.json()) as {
          candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }>;
        };
        const text = envelope.candidates?.[0]?.content?.parts
          ?.map((part) => part.text)
          .find((value): value is string => typeof value === 'string');
        if (!text) throw new Error('Missing output text');
        return schema.parse(JSON.parse(text));
      } catch {
        throw invalidModelOutput('gemini');
      }
    },
  };
}
