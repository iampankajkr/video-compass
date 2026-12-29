import type { AppError, AppErrorCode } from '../../domain/errors';

export type ErrorAdvice = { title: string; help: string; action: 'retry' | 'settings' | null };

const ADVICE: Partial<Record<AppErrorCode, ErrorAdvice>> = {
  KEY_MISSING: {
    title: 'Connect your AI key again',
    help: 'It was only kept until Chrome closed.',
    action: 'settings',
  },
  KEY_INVALID: {
    title: 'This API key was not accepted',
    help: 'Check that you copied all of it, or create a new one.',
    action: 'settings',
  },
  MODEL_UNAVAILABLE: {
    title: 'Your key cannot use this model',
    help: 'Pick another model in settings.',
    action: 'settings',
  },
  PROVIDER_PERMISSION_MISSING: {
    title: 'Chrome is blocking the AI provider',
    help: 'Connect again and choose Allow when Chrome asks.',
    action: 'settings',
  },
  PROVIDER_RATE_LIMITED: {
    title: 'Too many requests',
    help: 'Wait about a minute, then try again.',
    action: 'retry',
  },
  PROVIDER_UNAVAILABLE: {
    title: 'The AI provider is having trouble',
    help: 'It kept failing on its side. Try again in a few minutes, or use another model.',
    action: 'retry',
  },
  PROVIDER_BAD_REQUEST: {
    title: 'The AI provider rejected this request',
    help: 'The reason is below. Another model may work.',
    action: 'retry',
  },
  PROVIDER_DECLINED: {
    title: 'The AI declined to answer about this video',
    help: 'Its safety or copyright rules stopped the reply. The transcript still works.',
    action: null,
  },
  PROVIDER_TIMEOUT: {
    title: 'The AI took too long to reply',
    help: 'It may be busy. Try again in a moment.',
    action: 'retry',
  },
  INVALID_MODEL_OUTPUT: {
    title: 'The AI returned an unusable answer',
    help: 'Trying again usually fixes this.',
    action: 'retry',
  },
  NETWORK_ERROR: {
    title: 'No connection to the AI provider',
    help: 'Check your internet connection and try again.',
    action: 'retry',
  },
  CAPTIONS_UNAVAILABLE: {
    title: 'This video has no captions',
    help: 'Guides, answers and quizzes all come from captions, so there is nothing to read here.',
    action: 'retry',
  },
  LYRICS_UNAVAILABLE: {
    title: 'No lyrics for this song',
    help: 'Lyrics come from YouTube’s captions, and this video has none.',
    action: 'retry',
  },
  NO_NEW_QUESTIONS: {
    title: 'No new questions for this video',
    help: 'The quiz has covered what it says. Try again to start over.',
    action: 'retry',
  },
  NO_SPEECH: {
    title: 'There are no words in this video',
    help: 'Its captions only mark music or sounds, so there is nothing to summarize.',
    action: null,
  },
  CAPTION_REQUEST_REJECTED: {
    title: 'YouTube did not load the transcript',
    help: 'Reload the video page, then try again.',
    action: 'retry',
  },
  UNSUPPORTED_PAGE: {
    title: 'Open a YouTube video',
    help: 'You get a short guide, answers to your questions and a searchable transcript.',
    action: null,
  },
  UNSUPPORTED_VIDEO_STATE: {
    title: 'Shorts are not supported',
    help: 'Open a full-length video instead.',
    action: null,
  },
};

export function describeError(error: AppError): ErrorAdvice {
  if (error.code === 'PROVIDER_QUOTA_EXCEEDED') {
    return {
      title: error.message,
      help: error.retryable
        ? 'Wait a minute and try again. If it still fails, the daily limit is used up.'
        : 'Add credit with your provider, or connect a different key.',
      action: error.retryable ? 'retry' : 'settings',
    };
  }
  return (
    ADVICE[error.code] ?? {
      title: 'This video could not be read',
      help: 'Reload the page, then try again.',
      action: 'retry',
    }
  );
}
