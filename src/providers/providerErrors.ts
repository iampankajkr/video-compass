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

export async function mapProviderError(
  provider: ProviderId,
  cause: Response | unknown,
): Promise<AppError> {
  const providerName = provider === 'openai' ? 'OpenAI' : 'Gemini';
  if (cause instanceof Response) {
    const requestId = requestIdFrom(cause);
    const withId = (error: Omit<AppError, 'requestId'>): AppError =>
      requestId ? { ...error, requestId } : error;
    if (cause.status === 401 || cause.status === 403 || cause.status === 400) {
      return withId({
        code: 'KEY_INVALID',
        message: `${providerName} rejected the credentials or model selection.`,
        retryable: false,
      });
    }
    if (cause.status === 429) {
      const quota = await isQuotaError(cause);
      return withId({
        code: quota ? 'PROVIDER_QUOTA_EXCEEDED' : 'PROVIDER_RATE_LIMITED',
        message: quota
          ? `${providerName} quota is exhausted.`
          : `${providerName} is rate limiting requests. Try again shortly.`,
        retryable: !quota,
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

  if (cause instanceof DOMException && cause.name === 'AbortError') {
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

export function invalidModelOutput(provider: ProviderId): AppError {
  return {
    code: 'INVALID_MODEL_OUTPUT',
    message: `${provider === 'openai' ? 'OpenAI' : 'Gemini'} returned an invalid structured response.`,
    retryable: true,
  };
}
