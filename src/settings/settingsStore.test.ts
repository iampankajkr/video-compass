import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { containsProviderPermission, requestProviderPermission } from '../providers/permissions';
import { createSettingsStore } from './settingsStore';

beforeEach(() => {
  fakeBrowser.reset();
});

describe('settings store', () => {
  it('stores validated keys in session by default and omits them from public settings', async () => {
    const store = createSettingsStore(fakeBrowser.storage);

    await store.saveConnection({
      provider: 'openai',
      model: 'gpt-5.6-luna',
      apiKey: 'sk-session-secret',
      remember: false,
      validated: true,
    });

    expect(await store.getApiKey()).toBe('sk-session-secret');
    expect(await store.getPublicSettings()).toMatchObject({
      connection: { provider: 'openai', model: 'gpt-5.6-luna', remember: false },
    });
    expect(JSON.stringify(await store.getPublicSettings())).not.toContain('sk-session-secret');
    expect(JSON.stringify(await fakeBrowser.storage.local.get())).not.toContain(
      'sk-session-secret',
    );
  });

  it('persists only after opt-in and removes duplicate copies when mode changes', async () => {
    const store = createSettingsStore(fakeBrowser.storage);
    await store.saveConnection({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      apiKey: 'remembered-secret',
      remember: true,
      validated: true,
    });
    expect(JSON.stringify(await fakeBrowser.storage.local.get())).toContain('remembered-secret');
    expect(JSON.stringify(await fakeBrowser.storage.session.get())).not.toContain(
      'remembered-secret',
    );

    await store.saveConnection({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      apiKey: 'session-secret',
      remember: false,
      validated: true,
    });
    expect(JSON.stringify(await fakeBrowser.storage.local.get())).not.toContain(
      'remembered-secret',
    );
    expect(JSON.stringify(await fakeBrowser.storage.session.get())).toContain('session-secret');
  });

  it('rejects unvalidated connections and deletes every key copy on disconnect', async () => {
    const store = createSettingsStore(fakeBrowser.storage);
    await expect(
      store.saveConnection({
        provider: 'openai',
        model: 'gpt-5.6-luna',
        apiKey: 'unchecked',
        remember: true,
        validated: false,
      }),
    ).rejects.toThrow('validated');

    await store.saveConnection({
      provider: 'openai',
      model: 'gpt-5.6-luna',
      apiKey: 'validated-secret',
      remember: true,
      validated: true,
    });
    await store.forgetConnection();

    expect(await store.getApiKey()).toBeNull();
    expect((await store.getPublicSettings()).connection).toBeNull();
    expect(JSON.stringify(await fakeBrowser.storage.local.get())).not.toContain('validated-secret');
    expect(JSON.stringify(await fakeBrowser.storage.session.get())).not.toContain(
      'validated-secret',
    );
  });

  it('restricts sensitive storage to trusted extension contexts', async () => {
    const localAccess = vi.fn().mockResolvedValue(undefined);
    const sessionAccess = vi.fn().mockResolvedValue(undefined);
    const store = createSettingsStore({
      ...fakeBrowser.storage,
      local: { ...fakeBrowser.storage.local, setAccessLevel: localAccess },
      session: { ...fakeBrowser.storage.session, setAccessLevel: sessionAccess },
    });

    await store.initializeSecurity();

    expect(localAccess).toHaveBeenCalledWith({ accessLevel: 'TRUSTED_CONTEXTS' });
    expect(sessionAccess).toHaveBeenCalledWith({ accessLevel: 'TRUSTED_CONTEXTS' });
  });

  it('stores a caption preference without changing connection secrets', async () => {
    const store = createSettingsStore(fakeBrowser.storage);
    await store.savePreferences({ captionLanguage: 'fr-CA' });
    expect(await store.getPublicSettings()).toMatchObject({ captionLanguage: 'fr-CA' });
  });

  it('changes the model without asking for the key again', async () => {
    const store = createSettingsStore(fakeBrowser.storage);
    await store.saveConnection({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      apiKey: 'secret-value',
      remember: false,
      validated: true,
    });
    await store.savePreferences({ model: 'gemini-3.5-flash-lite' });
    expect((await store.getPublicSettings()).connection?.model).toBe('gemini-3.5-flash-lite');
    expect(await store.getApiKey()).toBe('secret-value');
  });
});

describe('provider host permissions', () => {
  it('requests and checks only the selected fixed provider origin', async () => {
    const request = vi.fn().mockResolvedValue(true);
    const contains = vi.fn().mockResolvedValue(true);

    await expect(requestProviderPermission('openai', { request, contains })).resolves.toBe(true);
    await expect(containsProviderPermission('gemini', { request, contains })).resolves.toBe(true);

    expect(request).toHaveBeenCalledWith({ origins: ['https://api.openai.com/*'] });
    expect(contains).toHaveBeenCalledWith({
      origins: ['https://generativelanguage.googleapis.com/*'],
    });
  });
});
