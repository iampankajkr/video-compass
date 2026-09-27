import { useState, type FormEvent } from 'react';
import type { ProviderId } from '../../domain/digest';
import { PROVIDER_CONFIGS } from '../../providers/config';
import { PrivacyNotice } from './PrivacyNotice';

type ConnectInput = {
  provider: ProviderId;
  model: string;
  apiKey: string;
  remember: boolean;
};

type ConnectResult = { ok: true } | { ok: false; error: { message: string } };

export type ProviderSetupProps = {
  requestPermission(provider: ProviderId): Promise<boolean>;
  connect(input: ConnectInput): Promise<ConnectResult>;
  onConnected?: () => void;
};

export function ProviderSetup({ requestPermission, connect, onConnected }: ProviderSetupProps) {
  const [provider, setProvider] = useState<ProviderId>('openai');
  const [model, setModel] = useState(PROVIDER_CONFIGS.openai.defaultModel);
  const [apiKey, setApiKey] = useState('');
  const [remember, setRemember] = useState(false);
  const [pending, setPending] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');

  const chooseProvider = (next: ProviderId) => {
    setProvider(next);
    setModel(PROVIDER_CONFIGS[next].defaultModel);
    setStatus('');
    setError('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setStatus('');
    setError('');
    try {
      if (!(await requestPermission(provider))) {
        setError('Provider permission was not granted. No key was sent.');
        return;
      }
      const result = await connect({ provider, model: model.trim(), apiKey, remember });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setApiKey('');
      setStatus(
        remember
          ? 'Connected. The key is remembered on this device.'
          : 'Connected for this browser session.',
      );
      onConnected?.();
    } catch {
      setError('The provider connection could not be completed.');
    } finally {
      setPending(false);
    }
  };

  return (
    <section className="setup-card" aria-labelledby="setup-title">
      <p className="eyebrow">Bring your own key</p>
      <h2 id="setup-title">Connect an AI provider</h2>
      <p className="muted">Your key talks directly to the provider you select.</p>
      <form onSubmit={submit}>
        <label>
          <span>AI provider</span>
          <select
            value={provider}
            onChange={(event) => chooseProvider(event.target.value as ProviderId)}
          >
            <option value="openai">OpenAI</option>
            <option value="gemini">Google Gemini</option>
          </select>
        </label>
        <label>
          <span>Model</span>
          <input value={model} onChange={(event) => setModel(event.target.value)} required />
        </label>
        <label>
          <span>API key</span>
          <input
            type="password"
            value={apiKey}
            onChange={(event) => setApiKey(event.target.value)}
            autoComplete="off"
            required
          />
        </label>
        <label className="check-row">
          <input
            type="checkbox"
            checked={remember}
            onChange={(event) => setRemember(event.target.checked)}
          />
          <span>Remember API key on this device</span>
        </label>
        {remember ? (
          <p className="warning">
            The key is stored in Chrome extension storage and is not encrypted by Video Compass. Use
            session-only mode on shared devices.
          </p>
        ) : null}
        <button className="primary-button" type="submit" disabled={pending}>
          {pending ? 'Connecting…' : 'Connect provider'}
        </button>
      </form>
      {status ? <p role="status">{status}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      <PrivacyNotice />
    </section>
  );
}
