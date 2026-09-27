import type { ProviderId } from '../domain/digest';

export type ProviderConfig = {
  id: ProviderId;
  displayName: string;
  origin: string;
  defaultModel: string;
};

export const PROVIDER_CONFIGS: Record<ProviderId, ProviderConfig> = {
  openai: {
    id: 'openai',
    displayName: 'OpenAI',
    origin: 'https://api.openai.com/*',
    defaultModel: 'gpt-5.6-luna',
  },
  gemini: {
    id: 'gemini',
    displayName: 'Google Gemini',
    origin: 'https://generativelanguage.googleapis.com/*',
    defaultModel: 'gemini-3.8-flash',
  },
};

export function getProviderConfig(provider: ProviderId): ProviderConfig {
  const config = PROVIDER_CONFIGS[provider];
  if (!config) throw new Error('Unsupported provider.');
  return config;
}
