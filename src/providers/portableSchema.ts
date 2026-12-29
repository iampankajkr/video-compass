import { z } from 'zod';

const UNSUPPORTED_KEYWORDS = new Set([
  '$schema',
  'minLength',
  'maxLength',
  'minimum',
  'maximum',
  'minItems',
  'maxItems',
  'pattern',
]);

function strip(value: unknown, areNames = false): unknown {
  if (Array.isArray(value)) return value.map((item) => strip(item));
  if (typeof value !== 'object' || value === null) return value;
  const result = Object.fromEntries(
    Object.entries(value)
      // Keys inside "properties" are field names, which may match a keyword.
      .filter(([key]) => areNames || !UNSUPPORTED_KEYWORDS.has(key))
      .map(([key, child]) => [key, strip(child, !areNames && key === 'properties')]),
  );
  // OpenAI's strict mode requires every object to be closed.
  return !areNames && 'properties' in value ? { ...result, additionalProperties: false } : result;
}

/**
 * Structured-output endpoints accept only part of JSON Schema. Length limits are dropped here,
 * because large ones can make a schema too complex for Gemini. Every reply is still parsed with the
 * original schema.
 */
export function portableJsonSchema(schema: z.ZodType): unknown {
  return strip(z.toJSONSchema(schema, { io: 'input' }));
}
