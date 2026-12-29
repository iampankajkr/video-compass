import { z } from 'zod';
import type { AppError } from '../domain/errors';
import type { ProviderId } from '../domain/digest';

function requestIdFrom(response: Response): string | undefined {
  const value =
    response.headers.get('x-request-id') ?? response.headers.get('x-goog-request-id') ?? undefined;
  return value && value.length <= 200 ? value : undefined;
}

async function isQuotaError(response: Response): Promise<boolean> {
  if (response.status !== 429) return false;
  try {
    const body = (await response.clone().json()) as {
      error?: { code?: unknown; type?: unknown; status?: unknown };
    };
    const markers = [body.error?.code, body.error?.type, body.error?.status]
      .filter((value): value is string => typeof value === 'string')
      .map((value) => value.toLowerCase());
    return markers.some((value) => value.includes('quota') || value.includes('resource_exhausted'));
  } catch {
    return false;
  }
}

async function isKeyError(response: Response): Promise<boolean> {
  try {
    return /API_KEY_INVALID|API key not valid|API key expired/i.test(await response.clone().text());
  } catch {
    return false;
  }
}

async function detailFrom(provider: string, response: Response): Promise<string> {
  let reported = '';
  try {
    const body = (await response.clone().json()) as {
      error?: { status?: unknown; code?: unknown; message?: unknown };
    };
    reported = [body.error?.status ?? body.error?.code, body.error?.message]
      .filter((value): value is string => typeof value === 'string')
      .join(': ')
      // Long unbroken tokens can be keys.
      .replace(/[A-Za-z0-9_\-*.]{20,}/g, '[removed]');
  } catch {
    // The status alone is still useful.
  }
  return `${provider} ${response.status} ${reported}`.trim().slice(0, 400);
}

export async function mapProviderError(
  provider: ProviderId,
  cause: Response | unknown,
): Promise<AppError> {
  const providerName = provider === 'openai' ? 'OpenAI' : 'Gemini';
  if (cause instanceof Response) {
    const requestId = requestIdFrom(cause);
    const detail = await detailFrom(providerName, cause);
    const withId = (error: Omit<AppError, 'requestId'>): AppError => ({
      ...error,
      detail,
      ...(requestId ? { requestId } : {}),
    });
    if (cause.status === 404) {
      return withId({
        code: 'MODEL_UNAVAILABLE',
        message: `${providerName} does not offer this model to your key.`,
        retryable: false,
      });
    }
    if (cause.status === 400 && !(await isKeyError(cause))) {
      return withId({
        code: 'PROVIDER_BAD_REQUEST',
        message: `${providerName} could not process this request.`,
        retryable: true,
      });
    }
    if (cause.status === 401 || cause.status === 403 || cause.status === 400) {
      return withId({
        code: 'KEY_INVALID',
        message: `${providerName} did not accept this API key.`,
        retryable: false,
      });
    }
    if (cause.status === 429) {
      const quota = await isQuotaError(cause);
      return withId({
        code: quota ? 'PROVIDER_QUOTA_EXCEEDED' : 'PROVIDER_RATE_LIMITED',
        message: quota
          ? provider === 'gemini'
            ? 'You have reached the Gemini usage limit for now.'
            : 'Your OpenAI account has no credit left.'
          : `${providerName} is rate limiting requests. Try again shortly.`,
        // Gemini uses the same status for its per-minute and daily limits.
        retryable: !quota || provider === 'gemini',
      });
    }
    if (cause.status >= 500) {
      return withId({
        code: 'PROVIDER_UNAVAILABLE',
        message: `${providerName} is temporarily unavailable.`,
        retryable: true,
      });
    }
    return withId({
      code: 'PROVIDER_UNAVAILABLE',
      message: `${providerName} could not complete the request.`,
      retryable: false,
    });
  }

  const reason = (cause as { name?: unknown } | null | undefined)?.name;
  if (reason === 'TimeoutError') {
    return {
      code: 'PROVIDER_TIMEOUT',
      message: `${providerName} took too long to reply.`,
      retryable: true,
    };
  }
  if (reason === 'AbortError') {
    return {
      code: 'OPERATION_CANCELLED',
      message: 'The operation was cancelled.',
      retryable: true,
    };
  }
  return {
    code: 'NETWORK_ERROR',
    message: `Could not reach ${providerName}. Check your connection and try again.`,
    retryable: true,
  };
}

/** Says which field was wrong, never what the reply contained. */
function describeInvalid(cause: unknown): string | undefined {
  if (cause instanceof z.ZodError) {
    const issue = cause.issues[0];
    return issue && `Invalid reply at ${issue.path.join('.') || 'top level'}: ${issue.code}`;
  }
  return cause instanceof SyntaxError ? 'The reply was empty or was not complete JSON.' : undefined;
}

export function invalidModelOutput(provider: ProviderId, cause?: unknown): AppError {
  const detail = describeInvalid(cause);
  return {
    code: 'INVALID_MODEL_OUTPUT',
    message: `${provider === 'openai' ? 'OpenAI' : 'Gemini'} returned an invalid structured response.`,
    retryable: true,
    ...(detail ? { detail } : {}),
  };
}
