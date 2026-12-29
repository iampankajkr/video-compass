import type { z } from 'zod';
import type { Generated, ProviderAdapter, StructuredGenerationInput } from '../providers/provider';
import { invalidModelOutput } from '../providers/providerErrors';

/** Asks once more when a reply cannot be used, telling the model what was wrong. */
export async function generateWithRepair<T>(
  adapter: ProviderAdapter,
  request: StructuredGenerationInput,
  schema: z.ZodType<T>,
  isUsable: (value: T) => boolean = () => true,
  signal?: AbortSignal,
): Promise<Generated<T>> {
  for (let attempt = 0; ; attempt += 1) {
    try {
      const result = await adapter.generateStructured(
        attempt === 0
          ? request
          : {
              ...request,
              prompt: `${request.prompt}\n<repair>Previous output was invalid. Return a corrected result that matches the schema and uses only line numbers from the transcript.</repair>`,
            },
        schema,
        signal,
      );
      if (!isUsable(result.value)) throw invalidModelOutput(adapter.id);
      return result;
    } catch (error) {
      const isInvalid =
        typeof error === 'object' &&
        error !== null &&
        'code' in error &&
        error.code === 'INVALID_MODEL_OUTPUT';
      if (!isInvalid || attempt === 1) throw error;
    }
  }
}
