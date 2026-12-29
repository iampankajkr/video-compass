import { useState, type FormEvent } from 'react';
import type { ProviderId } from '../../domain/digest';
import { PROVIDER_CONFIGS } from '../../providers/config';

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

const CHOICES: ReadonlyArray<{ id: ProviderId; note: string; keyUrl: string }> = [
  { id: 'gemini', note: 'Has a free tier', keyUrl: 'https://aistudio.google.com/apikey' },
  { id: 'openai', note: 'Paid', keyUrl: 'https://platform.openai.com/api-keys' },
];

export function ProviderSetup({ requestPermission, connect, onConnected }: ProviderSetupProps) {
  const [provider, setProvider] = useState<ProviderId>('gemini');
  const [model, setModel] = useState(PROVIDER_CONFIGS.gemini.defaultModel);
  const [apiKey, setApiKey] = useState('');
  const [remember, setRemember] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const { displayName } = PROVIDER_CONFIGS[provider];
  const { keyUrl } = CHOICES.find(({ id }) => id === provider)!;

  const chooseProvider = (next: ProviderId) => {
    setProvider(next);
    setModel(PROVIDER_CONFIGS[next].defaultModel);
    setError('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    setPending(true);
    setError('');
    try {
      if (!(await requestPermission(provider))) {
        setError(`Chrome needs your permission to contact ${displayName}. No key was sent.`);
        return;
      }
      const result = await connect({ provider, model: model.trim(), apiKey, remember });
      if (!result.ok) {
        setError(result.error.message);
        return;
      }
      setApiKey('');
      onConnected?.();
    } catch {
      setError(`Could not connect to ${displayName}. Try again.`);
    } finally {
      setPending(false);
    }
  };

  return (
    <form className="setup" onSubmit={submit}>
      <fieldset className="choices">
        <legend>AI provider</legend>
        {CHOICES.map(({ id, note }) => (
          <label key={id}>
            <input
              type="radio"
              name="provider"
              checked={provider === id}
              onChange={() => chooseProvider(id)}
            />
            <span className="choice-name">{PROVIDER_CONFIGS[id].displayName}</span>
            <span className="hint">{note}</span>
          </label>
        ))}
      </fieldset>
      <div className="field">
        <label htmlFor="api-key">API key</label>
        <input
          id="api-key"
          type="password"
          value={apiKey}
          onChange={(event) => setApiKey(event.target.value)}
          autoComplete="off"
          required
        />
        <a href={keyUrl} target="_blank" rel="noreferrer">
          Get a {displayName} key
        </a>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={remember}
          onChange={(event) => setRemember(event.target.checked)}
        />
        <span>Remember my key on this computer</span>
      </label>
      <p className="hint">
        {remember
          ? 'Your key is saved in Chrome without encryption. Leave this off on a shared computer.'
          : 'You will need to paste the key again each time you restart Chrome.'}
      </p>
      <details>
        <summary>Change model</summary>
        <div className="field">
          <label htmlFor="model">Model</label>
          <input
            id="model"
            list="known-models"
            value={model}
            onChange={(event) => setModel(event.target.value)}
            required
          />
          <datalist id="known-models">
            {PROVIDER_CONFIGS[provider].models.map(({ id, note }) => (
              <option key={id} value={id}>
                {note}
              </option>
            ))}
          </datalist>
        </div>
      </details>
      {error ? (
        <p className="form-error" role="alert">
          {error}
        </p>
      ) : null}
      <button className="button primary" type="submit" disabled={pending}>
        {pending ? 'Checking your key…' : 'Connect'}
      </button>
      <p className="hint">
        Captions and your questions go straight from Chrome to {displayName}. Video Compass has no
        server.
        {provider === 'gemini'
          ? ' On the free tier, Google may use what you send to improve its products.'
          : ''}
      </p>
    </form>
  );
}
