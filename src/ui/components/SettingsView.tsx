import { useState } from 'react';
import { PROVIDER_CONFIGS } from '../../providers/config';
import type { Settings } from '../state/panelReducer';
import { LANGUAGES, withCurrent } from '../utils/languages';
import { ProviderSetup, type ProviderSetupProps } from './ProviderSetup';

export type SettingsViewProps = ProviderSetupProps & {
  settings: Settings;
  guideCount: number;
  onPreferences(preferences: {
    captionLanguage?: string;
    guideLanguage?: string;
    model?: string;
  }): void;
  onDisconnect(): void;
  onClearGuides(): void;
};

export function SettingsView({
  settings,
  guideCount,
  onPreferences,
  onDisconnect,
  onClearGuides,
  ...setup
}: SettingsViewProps) {
  const [confirming, setConfirming] = useState(false);
  const { connection, hasKey, captionLanguage, guideLanguage } = settings;
  const guideOptions = withCurrent(
    LANGUAGES.map(([, name]) => [name, name] as const),
    guideLanguage,
  );
  return (
    <div className="settings">
      <section>
        <h2>AI key</h2>
        {connection && hasKey ? (
          <>
            <div className="connected">
              <div>
                <p className="connected-name">
                  {PROVIDER_CONFIGS[connection.provider].displayName} is connected
                </p>
                <p className="hint">
                  {connection.remember ? 'Remembered on this computer' : 'Until you close Chrome'}
                </p>
              </div>
              <button className="button" type="button" onClick={onDisconnect}>
                Disconnect
              </button>
            </div>
            <div className="field">
              <label htmlFor="active-model">Model</label>
              <select
                id="active-model"
                value={connection.model}
                onChange={(event) => onPreferences({ model: event.target.value })}
              >
                {withCurrent(
                  PROVIDER_CONFIGS[connection.provider].models.map(
                    ({ id, note }) => [id, `${id} (${note})`] as const,
                  ),
                  connection.model,
                ).map(([value, name]) => (
                  <option key={value} value={value}>
                    {name}
                  </option>
                ))}
              </select>
              {connection.provider === 'gemini' ? (
                <p className="hint">
                  If this model is busy, the other one is used for that request.
                </p>
              ) : null}
            </div>
          </>
        ) : (
          <ProviderSetup {...setup} />
        )}
      </section>
      <section>
        <h2>Languages</h2>
        <div className="field">
          <label htmlFor="guide-language">Write guides in</label>
          <select
            id="guide-language"
            value={guideLanguage}
            onChange={(event) => onPreferences({ guideLanguage: event.target.value })}
          >
            {guideOptions.map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="caption-language">Prefer captions in</label>
          <select
            id="caption-language"
            value={captionLanguage}
            onChange={(event) => onPreferences({ captionLanguage: event.target.value })}
          >
            {withCurrent(LANGUAGES, captionLanguage).map(([value, name]) => (
              <option key={value} value={value}>
                {name}
              </option>
            ))}
          </select>
        </div>
      </section>
      <section>
        <h2>Saved guides</h2>
        {guideCount === 0 ? (
          <p className="hint">No guides saved yet.</p>
        ) : confirming ? (
          <div className="confirm">
            <p>Delete all {guideCount} saved guides? This cannot be undone.</p>
            <button
              className="button danger"
              type="button"
              onClick={() => {
                onClearGuides();
                setConfirming(false);
              }}
            >
              Delete all
            </button>
            <button className="button" type="button" onClick={() => setConfirming(false)}>
              Keep them
            </button>
          </div>
        ) : (
          <button className="button" type="button" onClick={() => setConfirming(true)}>
            Delete all saved guides
          </button>
        )}
      </section>
    </div>
  );
}
