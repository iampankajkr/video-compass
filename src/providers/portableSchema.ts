import { z } from 'zod';

const UNSUPPORTED_KEYWORDS = new Set(['$schema', 'minLength', 'maxLength', 'pattern']);

function strip(value: unknown, areNames = false): unknown {
  if (Array.isArray(value)) return value.map((item) => strip(item));
  if (typeof value !== 'object' || value === null) return value;
  return Object.fromEntries(
    Object.entries(value)
      // Keys inside "properties" are field names, which may match a keyword.
      .filter(([key]) => areNames || !UNSUPPORTED_KEYWORDS.has(key))
      .map(([key, child]) => [key, strip(child, !areNames && key === 'properties')]),
  );
}

/**
 * Structured-output endpoints accept only part of JSON Schema. String limits are dropped here and
 * still enforced locally, because every response is parsed with the original schema.
 */
export function portableJsonSchema(schema: z.ZodType): unknown {
  return strip(z.toJSONSchema(schema));
}
