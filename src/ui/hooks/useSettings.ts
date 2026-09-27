import { useCallback, useEffect, useState } from 'react';
import { browser } from 'wxt/browser';
import type { ProviderId } from '../../domain/digest';
import { getProviderConfig } from '../../providers/config';

type PublicSettings = {
  connection: { provider: ProviderId; model: string; remember: boolean } | null;
  captionLanguage: string;
};

const fallback: PublicSettings = { connection: null, captionLanguage: 'en' };

export function useSettings() {
  const [settings, setSettings] = useState<PublicSettings>(fallback);
  const [loading, setLoading] = useState(true);

  const refresh = useCallback(async () => {
    try {
      const response = (await browser.runtime.sendMessage({ type: 'GET_SETTINGS' })) as {
        ok?: boolean;
        data?: PublicSettings;
      };
      if (response?.ok && response.data) setSettings(response.data);
    } catch {
      setSettings(fallback);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = window.setTimeout(() => void refresh(), 0);
    return () => window.clearTimeout(timeout);
  }, [refresh]);

  return {
    settings,
    loading,
    refresh,
    requestPermission: (provider: ProviderId) =>
      browser.permissions.request({ origins: [getProviderConfig(provider).origin] }),
    connect: async (input: {
      provider: ProviderId;
      model: string;
      apiKey: string;
      remember: boolean;
    }) =>
      (await browser.runtime.sendMessage({ type: 'CONNECT_PROVIDER', ...input })) as
        { ok: true } | { ok: false; error: { message: string } },
    setCaptionLanguage: async (captionLanguage: string) => {
      await browser.runtime.sendMessage({ type: 'SAVE_SETTINGS', captionLanguage });
      await refresh();
    },
    disconnect: async () => {
      await browser.runtime.sendMessage({ type: 'DISCONNECT_PROVIDER' });
      await refresh();
    },
    clearCache: async () => {
      await browser.runtime.sendMessage({ type: 'CLEAR_CACHE' });
    },
  };
}
