import type { z } from 'zod';
import type { ProviderId } from '../domain/digest';

export type ProviderConnectionInput = {
  apiKey: string;
  model: string;
};

export type StructuredGenerationInput = ProviderConnectionInput & {
  instructions: string;
  prompt: string;
  schemaName: string;
};

export type ValidatedConnection = {
  model: string;
};

/** The model is reported back because a busy one can be replaced by another. */
export type Generated<T> = { value: T; model: string };

export interface ProviderAdapter {
  readonly id: ProviderId;
  validateConnection(
    input: ProviderConnectionInput,
    signal?: AbortSignal,
  ): Promise<ValidatedConnection>;
  generateStructured<T>(
    input: StructuredGenerationInput,
    schema: z.ZodType<T>,
    signal?: AbortSignal,
  ): Promise<Generated<T>>;
}
