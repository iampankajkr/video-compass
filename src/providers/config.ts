import type { ProviderId } from '../domain/digest';

export type ProviderConfig = {
  id: ProviderId;
  displayName: string;
  origin: string;
  defaultModel: string;
  /** Offered in settings. Another model ID can be typed when connecting. */
  models: ReadonlyArray<{ id: string; note: string }>;
};

export const PROVIDER_CONFIGS: Record<ProviderId, ProviderConfig> = {
  openai: {
    id: 'openai',
    displayName: 'OpenAI',
    origin: 'https://api.openai.com/*',
    defaultModel: 'gpt-5.6-luna',
    models: [{ id: 'gpt-5.6-luna', note: 'recommended' }],
  },
  gemini: {
    id: 'gemini',
    displayName: 'Google Gemini',
    origin: 'https://generativelanguage.googleapis.com/*',
    defaultModel: 'gemini-3.5-flash-lite',
    models: [
      { id: 'gemini-3.5-flash-lite', note: 'fast, recommended' },
      { id: 'gemini-3.8-flash', note: 'more detailed, often busy' },
    ],
  },
};

export function getProviderConfig(provider: ProviderId): ProviderConfig {
  const config = PROVIDER_CONFIGS[provider];
  if (!config) throw new Error('Unsupported provider.');
  return config;
}

/** The model to use when the chosen one is busy or out of free requests. */
export function backupModel(provider: ProviderId, model: string): string | undefined {
  return PROVIDER_CONFIGS[provider].models.find(({ id }) => id !== model)?.id;
}
