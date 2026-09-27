import type { ProviderId } from '../../domain/digest';
import { ProviderSetup, type ProviderSetupProps } from './ProviderSetup';

export type SettingsViewProps = ProviderSetupProps & {
  connected: { provider: ProviderId; model: string; remember: boolean } | null;
  captionLanguage: string;
  onLanguageChange(language: string): Promise<void>;
  onDisconnect(): Promise<void>;
  onClearCache(): Promise<void>;
};

export function SettingsView({
  connected,
  captionLanguage,
  onLanguageChange,
  onDisconnect,
  onClearCache,
  ...setupProps
}: SettingsViewProps) {
  return (
    <section className="settings-view" aria-labelledby="settings-title">
      <h2 id="settings-title">Settings</h2>
      {connected ? (
        <div className="settings-card">
          <p>
            Connected to <strong>{connected.provider === 'openai' ? 'OpenAI' : 'Gemini'}</strong>{' '}
            with {connected.model}.
          </p>
          <label>
            <span>Preferred caption language</span>
            <input
              value={captionLanguage}
              onChange={(event) => void onLanguageChange(event.target.value)}
            />
          </label>
          <div className="button-row">
            <button type="button" onClick={() => void onClearCache()}>
              Clear summaries
            </button>
            <button type="button" className="danger-button" onClick={() => void onDisconnect()}>
              Disconnect provider
            </button>
          </div>
        </div>
      ) : (
        <ProviderSetup {...setupProps} />
      )}
    </section>
  );
}
