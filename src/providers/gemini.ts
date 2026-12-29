import { z } from 'zod';
import { AppErrorSchema, appError } from '../domain/errors';
import { backupModel } from './config';
import { portableJsonSchema } from './portableSchema';
import { invalidModelOutput, mapProviderError } from './providerErrors';
import type {
  ProviderAdapter,
  ProviderConnectionInput,
  StructuredGenerationInput,
} from './provider';
import { readServerSentEvents } from './sse';
import { createIdleTimeout, sleep } from './timeout';

const GEMINI_BASE_URL = 'https://generativelanguage.googleapis.com/v1beta';
// A busy model can stay silent for a minute, so the first wait is short and then the backup is tried.
const REPLY_LIMITS_MS = [30_000, 60_000];
const RETRY_DELAYS_MS = [1_000, 3_000, 8_000];
const GIVE_UP_AFTER_MS = 120_000;

/** These concern one model only, so the same key may still work with another. */
const MODEL_ERRORS = ['PROVIDER_RATE_LIMITED', 'PROVIDER_QUOTA_EXCEEDED', 'MODEL_UNAVAILABLE'];
const TRANSIENT_ERRORS = ['PROVIDER_UNAVAILABLE', 'PROVIDER_TIMEOUT'];

const ChunkSchema = z.object({
  candidates: z
    .array(
      z.object({
        content: z
          .object({
            parts: z
              .array(z.object({ text: z.string().optional(), thought: z.boolean().optional() }))
              .optional(),
          })
          .optional(),
        finishReason: z.string().optional(),
      }),
    )
    .optional(),
  promptFeedback: z.object({ blockReason: z.string().optional() }).optional(),
  error: z.object({ code: z.number().optional(), message: z.string().optional() }).optional(),
});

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

/** Reading a transcript needs little reasoning. Older models reject this setting. */
function thinkingFor(model: string) {
  return /^gemini-(?:[3-9]|\d{2})/.test(model)
    ? { thinkingConfig: { thinkingLevel: 'low' as const } }
    : {};
}

function refuse(reason: string | undefined) {
  if (!reason || reason === 'STOP') return;
  if (reason === 'MAX_TOKENS') {
    throw { ...invalidModelOutput('gemini'), detail: 'Gemini stopped early: MAX_TOKENS' };
  }
  throw {
    ...appError('PROVIDER_DECLINED', 'Gemini declined to answer about this video.'),
    detail: `Gemini stopped: ${reason}`,
  };
}

async function readText(response: Response, touch: () => void): Promise<string> {
  if (!response.body) return '';
  let text = '';
  for await (const data of readServerSentEvents(response.body)) {
    touch();
    const chunk = ChunkSchema.parse(JSON.parse(data));
    if (chunk.error) {
      throw await mapProviderError(
        'gemini',
        new Response(JSON.stringify({ error: chunk.error }), { status: chunk.error.code ?? 500 }),
      );
    }
    refuse(chunk.promptFeedback?.blockReason);
    const candidate = chunk.candidates?.[0];
    for (const part of candidate?.content?.parts ?? []) if (!part.thought) text += part.text ?? '';
    refuse(candidate?.finishReason);
  }
  return text;
}

export function createGeminiAdapter(
  fetchImpl: typeof fetch = fetch,
  { replyLimitsMs = REPLY_LIMITS_MS, retryDelaysMs = RETRY_DELAYS_MS } = {},
): ProviderAdapter {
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
      const jsonSchema = portableJsonSchema(schema);

      const attempt = async (model: string, enforceSchema: boolean, limitMs: number) => {
        const timeout = createIdleTimeout(limitMs, signal);
        try {
          const response = await request(
            fetchImpl,
            `${GEMINI_BASE_URL}/models/${encodeURIComponent(model)}:streamGenerateContent?alt=sse`,
            {
              method: 'POST',
              headers: { 'x-goog-api-key': input.apiKey, 'Content-Type': 'application/json' },
              body: JSON.stringify({
                systemInstruction: { parts: [{ text: input.instructions }] },
                contents: [
                  {
                    role: 'user',
                    parts: [
                      {
                        text: enforceSchema
                          ? input.prompt
                          : `${input.prompt}\n<output-schema>${JSON.stringify(jsonSchema)}</output-schema>\nReturn only JSON that matches output-schema.`,
                      },
                    ],
                  },
                ],
                generationConfig: {
                  responseMimeType: 'application/json',
                  ...(enforceSchema
                    ? { responseJsonSchema: jsonSchema, ...thinkingFor(model) }
                    : {}),
                },
              }),
              signal: timeout.signal,
            },
          );
          return schema.parse(JSON.parse(await readText(response, timeout.touch)));
        } catch (error) {
          if (AppErrorSchema.safeParse(error).success) throw error;
          if (timeout.signal.aborted) throw await mapProviderError('gemini', timeout.signal.reason);
          if (error instanceof SyntaxError || error instanceof z.ZodError) {
            throw invalidModelOutput('gemini', error);
          }
          throw await mapProviderError('gemini', error);
        } finally {
          timeout.stop();
        }
      };

      const started = Date.now();
      const backup = backupModel('gemini', input.model);
      let usable = backup ? [input.model, backup] : [input.model];
      let model = input.model;
      let enforceSchema = true;
      let retries = 0;
      let firstError: unknown;
      for (;;) {
        try {
          const limit = replyLimitsMs[Math.min(retries, replyLimitsMs.length - 1)]!;
          return { value: await attempt(model, enforceSchema, limit), model };
        } catch (error) {
          const code = AppErrorSchema.safeParse(error).data?.code ?? '';
          // Problems with the backup should not hide what happened to the model the viewer chose.
          firstError ??= error;
          if (code === 'PROVIDER_BAD_REQUEST' && enforceSchema) {
            // Gemini refuses schemas it finds too complex. The reply is validated here either way,
            // so describing the schema in the prompt is a safe second attempt.
            enforceSchema = false;
            continue;
          }
          if (MODEL_ERRORS.includes(code)) usable = usable.filter((name) => name !== model);
          else if (!TRANSIENT_ERRORS.includes(code)) throw error;
          const delay = retryDelaysMs[retries];
          const next = usable.find((name) => name !== model) ?? usable[0];
          if (!next || delay === undefined || Date.now() - started > GIVE_UP_AFTER_MS) {
            throw firstError;
          }
          retries += 1;
          model = next;
          try {
            await sleep(delay, signal);
          } catch (reason) {
            throw await mapProviderError('gemini', reason);
          }
        }
      }
    },
  };
}
